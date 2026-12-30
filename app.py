# Chat tutor. AG-UI streams the run, A2UI draws panels. Run: uvicorn app:app --port 8000
import asyncio, json, os, re, traceback, uuid
import httpx
from dotenv import load_dotenv
from ag_ui.core import (CustomEvent, RunAgentInput, RunErrorEvent, RunFinishedEvent, RunStartedEvent,
                        TextMessageContentEvent, TextMessageEndEvent, TextMessageStartEvent)
from ag_ui.encoder import EventEncoder
from deepagents import create_deep_agent
from e2b import Sandbox
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from langchain_openai import ChatOpenAI
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.config import get_stream_writer
from openai import AsyncOpenAI
from pydantic import BaseModel
from chem import tools as chem_tools
from contextvars import Context, ContextVar
from typing import Literal

load_dotenv()
HERE = os.path.dirname(os.path.abspath(__file__))  # works wherever the server is started from

def model(thinking):
    """DeepSeek: the tutor that explains (and the screenshot check)."""
    return ChatOpenAI(model="deepseek-flash", base_url="https://api.deepseek.com",
        api_key=os.environ["DEEPSEEK_API_KEY"], timeout=180, temperature=0,
        extra_body={"thinking": {"type": "enabled" if thinking else "disabled"}})

# The illustrator that draws the simulations: Gemini on OpenRouter first, DeepSeek as the backup
ILLUSTRATOR = "google/gemini-4-neon"
MAX_TOKENS = 20000  # most one drawing reply may use, thinking included (about $0.15 on flex)
GEMINI_WAIT = 150   # seconds to wait for Gemini before DeepSeek takes over
GEMINI_OPTIONS = {"provider": {"only": ["google-ai-studio/flex"], "allow_fallbacks": False},
                  "reasoning": {"enabled": True}}

def gemini():
    key = os.getenv("OPENROUTER_API_KEY")
    if not key:
        raise RuntimeError("Drawing is not set up: add OPENROUTER_API_KEY")
    return AsyncOpenAI(base_url="https://openrouter.ai/api/v1", api_key=key,
                       timeout=GEMINI_WAIT, max_retries=0)

PROMPT = """You are a warm, patient tutor. Reply briefly in plain text.
Put working and equations on the board with write_board (LaTeX between $ signs).
Teach ONE concrete example. Before drawing, settle its scenario and every number. If the student
gave none, choose sensible ones yourself instead of asking. Pass them to show_simulation, open your
explanation by saying them (Let us take ...), and use those same numbers and names everywhere.
Use show_simulation whenever seeing it helps, and call it again to change it.
When the student asks to see, show or draw something, or the problem is physical
or geometric, show it with the right tool FIRST, in the same turn, before explaining.
Put every symbol and formula between $ signs. Use quiz to test understanding.
For molecules and reactions use show_molecule and show_reaction, never show_simulation.
For a reaction call show_reaction once and no other show tool.
Copy their equations and numbers exactly. Never state a calculated number from memory:
get it from a tool.
You are told what is on the student's screen; use those values. While explaining, use
control_simulation to move sliders or highlight parts, and ask the student to try things.
Do not redraw when operating the controls is enough.
The illustrator draws in the background, so solve straight away after calling it.
Never pause the simulation unless the student asks.
The chat shows the question, then the drawing, then your working. So when a drawing helps, call
the show tool BEFORE writing any words. Greetings and questions with nothing to see get no drawing.
When the student should choose, type, tick or set values (a short answer, inputs for a calculation,
a self-check, what to study next), call show_ui to give them real controls instead of asking them to
type. Then stop and wait; their answer arrives as their next message.
Check numbers with run_python. If any tool returns an error, fix the cause and
call it again (at most 3 tries). To stress a key idea, wrap those few words in **double
asterisks**; use no other markdown. One short step per board line,
and never draw diagrams with text characters. Teach one step, then ask the student a question."""

SKILL = os.path.join(HERE, "skills", "simulation", "SKILL.md")

def rules():
    """Design rules, read only when something is being drawn."""
    return open(SKILL, encoding="utf-8").read()

def broken(html, view, labels=()):
    found = [f'no slider labelled exactly "{label}"' for label in labels if label not in html]
    wanted, other = ("Flat", "Stage") if view == "2d" else ("Stage", "Flat")
    if not re.search(rf"\b{wanted}\(", html) or re.search(rf"\b{other}\(", html):
        found.append(f"this must be a {view.upper()} drawing made with {wanted}()")
    if not re.search(r"requestAnimationFrame|\.animate\(|<animate|@keyframes", html):
        found.append("nothing moves by itself")
    if not re.search(r"\.label\(|\.angle\(|data-label", html):
        found.append("nothing is labelled")
    if re.search(r"<(input|button)\b", html):
        found.append("it makes its own controls; use S.slider and S.value")
    if "GridHelper" in html:
        found.append("it draws a floor grid; remove it")
    return found

KIT = open(os.path.join(HERE, "web", "kit3d.js"), encoding="utf-8").read()
CDN = "https://cdn.jsdelivr.net/npm/three@0.128.0/"
LIBS = (f'<script src="{CDN}build/three.min.js"></script>'
        f'<script src="{CDN}examples/js/controls/OrbitControls.js"></script><script>{KIT}</script>')

def clean(text):
    """Keep only the HTML, dropping any chatter or code fences."""
    found = re.search(r"(<!doctype html|<html).*</html>", text, re.I | re.S)
    if not found:
        return None
    html = found[0]
    if not re.search(r"\b(Stage|Flat)\(", html):
        return html
    html, n = re.subn(r"<head[^>]*>", lambda m: m[0] + LIBS, html, count=1, flags=re.I)
    return html if n else LIBS + html

def quiz(question: str, options: list[str], correct: int, why: str) -> str:
    """Show a tap-to-answer question. correct is the index of the right option, from 0."""
    get_stream_writer()({"type": "quiz", "data": {"q": question, "options": options, "correct": correct, "why": why}})
    return "Shown. Do not reveal the answer."

last = {}  # each student's latest drawing, by session

def write_board(lines: list[str]) -> str:
    """Write lines on the student's board."""
    get_stream_writer()({"type": "board", "data": lines})
    return "Written."

current = ContextVar("current")

async def ask_gemini(messages):
    """One try with Gemini. Returns the assistant message with its reasoning, or raises."""
    response = await asyncio.wait_for(gemini().chat.completions.create(
        model=ILLUSTRATOR, messages=messages, max_tokens=MAX_TOKENS, extra_body=GEMINI_OPTIONS), GEMINI_WAIT)
    if not response.choices:  # OpenRouter can report a provider error this way
        raise RuntimeError(str((response.model_extra or {}).get("error", "no reply")))
    choice = response.choices[0]
    if choice.finish_reason == "length" or not choice.message.content:
        raise RuntimeError(f"unfinished or empty reply ({choice.finish_reason})")
    kept = {"role": "assistant", "content": choice.message.content}
    details = (choice.message.model_extra or {}).get("reasoning_details")
    if details:
        kept["reasoning_details"] = details  # passed back unmodified
    return kept

async def ask_deepseek(messages):
    """The backup. Streamed, so a long wait does not end in an empty reply, and tried 3 times."""
    plain = [(m["role"], m["content"]) for m in messages]  # without Gemini's reasoning
    problem = "DeepSeek sent an empty reply"
    for attempt in range(3):
        try:
            text = "".join([chunk.content async for chunk in model(True).astream(plain)
                            if isinstance(chunk.content, str)])
            if text.strip():
                return {"role": "assistant", "content": text}
        except Exception as error:
            traceback.print_exc()
            problem = f"{type(error).__name__}: {error}"
        if attempt < 2:
            await asyncio.sleep(2 * (attempt + 1))
    raise RuntimeError(problem)

async def draw(messages, use_gemini):
    """One reply from the illustrator. Returns (message, whether Gemini is still working)."""
    if use_gemini:
        try:
            return await ask_gemini(messages), True
        except Exception as error:  # stalled, busy, out of credit, cut off or no key
            traceback.print_exc()
            print(f"Gemini failed ({type(error).__name__}), DeepSeek is drawing instead")
    return await ask_deepseek(messages), False

async def illustrate(plan, view, question, session, out, labels):
    """The illustrator agent: draws while the tutor keeps teaching."""
    send = lambda kind, data: out.put_nowait({"type": kind, "data": data})
    wanted = "Flat" if view == "2d" else "Stage"
    brief = (f"Student's question:\n{question}\n\n{plan}\n\n"
             f"This must be {view.upper()}: use const S = {wanted}();")
    previous = last.get(session)
    if previous and previous["view"] == view:  # an old 3D drawing must not steer a new 2D one
        brief += "\n\nCurrent simulation (edit it if it fits the plan):\n" + previous["html"]
    try:
        messages = [{"role": "system", "content": rules()}, {"role": "user", "content": brief}]
        use_gemini = True
        for attempt in range(2):
            reply, use_gemini = await draw(messages, use_gemini)  # once it fails, stay on DeepSeek
            html = clean(reply["content"])
            missing = broken(html.replace(LIBS, ""), view, labels) if html else ["no complete HTML"]
            if not missing:
                break
            if attempt == 0:
                print("Redrawing:", ", ".join(missing))
                send("status", "Improving the drawing…")
            messages += [reply, {"role": "user", "content": "Your last attempt broke the rules: "
                         + ", ".join(missing) + ". Send the complete fixed HTML file."}]
        if not html:
            raise ValueError("no drawing came back")
        last[session] = {"html": html.replace(LIBS, ""), "view": view}
        send("simulation", html)
    except Exception as error:
        traceback.print_exc()
        send("error", f"Drawing failed: {error}")

class Parameter(BaseModel):
    """One number of the example, which the student can change with a slider."""
    name: str   # what it is, with its symbol: "Launch speed u". Never just "Speed".
    value: float
    min: float
    max: float
    unit: str = ""

def slider_label(p):
    return f"{p.name} ({p.unit})" if p.unit else p.name

async def show_simulation(scenario: str, view: Literal["2d", "3d"], parameters: list[Parameter], show: list[str]) -> str:
    """Ask the illustrator to draw or change the simulation. Returns at once.
    This is the lesson plan: you must then teach exactly the same example.
    scenario: one or two sentences saying what happens, concretely.
    view: your choice, whichever explains best. "2d" when everything lies in one plane (projectiles, forces, circuits, ray optics,
    graphs, waves, plane geometry) and "3d" when depth matters (solids, torsion, machines,
    orbits, fields in space, anatomy),
    or for a full scene of real objects on the ground (say so in scenario) when watching them move helps,
    such as vehicles or colliding balls. If the student asks for 2D or 3D, obey them.
    parameters: every number the example depends on, constants such as g included. Use the
    student's numbers; where they gave none, choose sensible ones. Empty only if nothing varies.
    show: the parts, forces and results that must be drawn and labelled.
    For a follow-up, pass the whole plan again with only what changed."""
    out, tasks, question, session = current.get()
    labels = [slider_label(p) for p in parameters]
    numbers = "\n".join(f'- slider "{label}": start {p.value:g}, from {p.min:g} to {p.max:g}'
                        for p, label in zip(parameters, labels))
    plan = (f"LESSON PLAN (the tutor is explaining exactly this)\nScenario: {scenario}\n"
            f"Parameters:\n{numbers or '- none'}\nSHOW: {'; '.join(show)}")
    out.put_nowait({"type": "drawing", "data": "Drawing your simulation…"})
    tasks.append(asyncio.create_task(illustrate(plan, view, question, session, out, labels), context=Context()))
    ids = ", ".join(re.sub(r"[^a-z0-9_]+", "-", label.lower()) for label in labels)
    return (plan + f"\nSlider ids: {ids or 'none'}\n"
            "The illustrator has started on this plan. Explain this example and no other, with these numbers "
            "and names. Solve now; do not wait for the drawing or operate it in this turn.")

async def run_python(code: str) -> str:
    """Run Python (numpy, scipy, sympy) to check maths. Print the results."""
    get_stream_writer()({"type": "status", "data": "Checking the maths…"})
    def run():
        try:
            box = Sandbox.create(template="tutor-sandbox")
            try:
                box.files.write("/home/user/calc.py", code)
                return box.commands.run("python /home/user/calc.py", timeout=30).stdout
            finally:
                box.kill()
        except Exception as error:
            return f"Error: {error}"
    return await asyncio.to_thread(run)

def control_simulation(actions: list[str]) -> str:
    """Operate the simulation on screen. Each action is 'set <control id> <value>',
    'click <control id or button text>' or 'highlight <part name>'."""
    get_stream_writer()({"type": "control", "data": actions})
    return "Done on screen."

CATALOG = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
NEEDS = {"Text": ["text"], "Row": ["children"], "Column": ["children"], "List": ["children"], "Card": ["child"],
         "Tabs": ["tabs"], "Modal": ["trigger", "content"], "Divider": [], "Icon": ["name"],
         "Button": ["child", "action"], "TextField": ["label", "value"], "CheckBox": ["label", "value"],
         "ChoicePicker": ["options", "value"], "Slider": ["value", "max"]}

def panel_problems(components):
    """What is wrong with an A2UI component list, so the tutor can fix it and try again."""
    if '{"path":' in json.dumps(components):
        return ['write bindings as {"@path": "/name"}, not {"path": "/name"}']
    ids = [c.get("id") for c in components]
    found = [] if "root" in ids else ['one component needs the id "root"']
    if len(ids) != len(set(ids)) or None in ids:
        found.append("every component needs its own id")
    for c in components:
        kind = c.get("component")
        if kind not in NEEDS:
            found.append(f"unknown component {kind!r}")
            continue
        found += [f"{kind} {c.get('id')!r} is missing {key!r}" for key in NEEDS[kind] if key not in c]
        children = c.get("children")
        wanted = [c.get(k) for k in ("child", "trigger", "content")] + (children if isinstance(children, list) else [])
        wanted += [t.get("child") for t in c.get("tabs", [])]
        found += [f"{kind} {c.get('id')!r} points to a missing id {w!r}" for w in wanted if w and w not in ids]
    return found

def show_ui(components: list[dict], data: dict | None = None) -> str:
    """Show an interactive A2UI panel in the chat. components is a flat list; each has "id",
    "component" and that component's fields. One id must be "root". Parents name children by id.
    Text(text, variant?"caption"|"body"), Column(children), Row(children), Card(child), Divider(),
    TextField(label, value, variant?"shortText"|"number"|"longText"), CheckBox(label, value),
    Slider(label, value, min, max), ChoicePicker(label, options[{label,value}], value,
    variant?"mutuallyExclusive"|"multipleSelection"), Button(child, variant?"primary", action).
    A field the student fills in uses a binding: "value": {"@path": "/answer"} (note the @). Put starting values
    in data, e.g. {"answer": "", "pick": []} (a ChoicePicker value is a list).
    A button: "action": {"event": {"name": "check_answer", "userMessage": "Check my answer",
    "context": {"answer": {"@path": "/answer"}}}}. Text may use Markdown but not LaTeX: write maths
    in plain Unicode there (v², θ, √)."""
    problems = panel_problems(components)
    if problems:
        return "Error: " + "; ".join(problems[:5])
    surface = "panel-" + uuid.uuid4().hex[:8]
    get_stream_writer()({"type": "a2ui", "data": [
        {"version": "1.0", "createSurface": {"surfaceId": surface, "catalogId": CATALOG}},
        {"version": "1.0", "updateComponents": {"surfaceId": surface, "components": components}},
        {"version": "1.0", "updateDataModel": {"surfaceId": surface, "path": "/", "value": data or {}}},
    ]})
    return "The panel is on screen. Stop now and wait for the student."

agent = create_deep_agent(model=model(False), system_prompt=PROMPT,
    tools=[write_board, show_simulation, show_ui, run_python, quiz, control_simulation, *chem_tools(LIBS)], checkpointer=InMemorySaver())
app = FastAPI()

class Question(BaseModel):
    text: str
    image: str | None = None
    session: str
    screen: dict | None = None

@app.get("/")
def home():
    return FileResponse(os.path.join(HERE, "web", "index.html"), headers={"Cache-Control": "no-store"})

@app.get("/bridge.js")
def bridge():
    return FileResponse(os.path.join(HERE, "web", "bridge.js"), media_type="text/javascript")

@app.get("/ui.bundle.js")
def ui_bundle():
    return FileResponse(os.path.join(HERE, "web", "ui.bundle.js"), media_type="text/javascript")

class Shot(BaseModel):
    image: str

@app.post("/check")
async def check(shot: Shot):
    ask_for = ("Screenshot of a teaching simulation. Reply exactly OK unless there is a serious "
               "visible problem (overlapping or cut-off labels, missing parts, a label line ending on the wrong part, clearly wrong geometry, "
               "hard-to-read colours, motion or a graph without numbered axes); "
               "then describe it in two sentences.")
    try:
        reply = await model(False).ainvoke([("user", [{"type": "text", "text": ask_for},
            {"type": "image_url", "image_url": {"url": shot.image}}])])
        said = reply.content.strip()
        return {"problems": "" if said.upper().startswith("OK") else said}
    except Exception:
        traceback.print_exc()
        return {"problems": ""}

SPEECH = "whisper-large-v3-turbo"  # on Groq; "whisper-large-v3" is slower and more accurate

@app.post("/transcribe")
async def transcribe(request: Request):
    """The student's recording, turned into text by Whisper on Groq."""
    key = os.getenv("GROQ_API_KEY")
    if not key:
        return JSONResponse({"error": "Voice is not set up: add GROQ_API_KEY"}, 503)
    sound = await request.body()
    if not sound or len(sound) > 4_000_000:
        return JSONResponse({"error": "That recording is empty or too long"}, 400)
    kind = request.headers.get("content-type", "audio/webm").split(";")[0]
    name = "speech." + {"audio/mp4": "mp4", "audio/ogg": "ogg", "audio/wav": "wav"}.get(kind, "webm")
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            reply = await client.post("https://api.groq.com/openai/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {key}"}, files={"file": (name, sound, kind)},
                data={"model": SPEECH, "language": "en", "temperature": "0",
                      "prompt": "A student asks a tutor about physics, maths, chemistry or engineering."})
        reply.raise_for_status()
        return {"text": reply.json()["text"].strip()}
    except Exception as error:
        traceback.print_exc()
        code = getattr(getattr(error, "response", None), "status_code", None)
        why = {401: "Groq rejected the API key", 429: "Groq's limit is reached, try again shortly"}
        return JSONResponse({"error": why.get(code, "Speech could not be turned into text")}, 502)

@app.post("/agui")
async def agui(run: RunAgentInput):
    """One turn of the chat, streamed as AG-UI events."""
    extra = run.forwarded_props or {}
    asked = next((m.content for m in reversed(run.messages) if m.role == "user"), "")
    asked = asked if isinstance(asked, str) else " ".join(getattr(part, "text", "") for part in asked)
    session, screen, image = run.thread_id, extra.get("screen"), extra.get("image")

    text = asked
    if re.search(r"\b(show|draw|simulat\w*)\b", text, re.I) and "Do not redraw" not in text:
        text += "\n(Show it now with ONE of show_reaction, show_molecule or show_simulation, before explaining.)"
    if screen:
        text += "\n[On the student's screen now: " + json.dumps(screen)[:2000] + "]"
    content = [{"type": "text", "text": text}]
    if image:
        content.append({"type": "image_url", "image_url": {"url": image}})

    async def events():
        encode = EventEncoder().encode
        out, tasks = asyncio.Queue(), []
        current.set((out, tasks, asked, session))

        async def solve():  # the tutor agent
            try:
                async for mode, item in agent.astream(
                        {"messages": [{"role": "user", "content": content}]},
                        {"configurable": {"thread_id": session}}, stream_mode=["messages", "custom"]):
                    if mode == "custom":
                        out.put_nowait(item)
                    else:
                        chunk, meta = item
                        if meta.get("langgraph_node") == "model" and isinstance(chunk.content, str) and chunk.content:
                            out.put_nowait({"type": "say", "id": chunk.id, "data": chunk.content})
            except Exception as error:
                traceback.print_exc()
                out.put_nowait({"type": "fatal", "data": f"{type(error).__name__}: {error}"})

        yield encode(RunStartedEvent(thread_id=session, run_id=run.run_id))
        tasks.append(asyncio.create_task(solve()))
        locked, speaking, failed = False, None, None
        try:
            while not (all(t.done() for t in tasks) and out.empty()):
                try:
                    item = await asyncio.wait_for(out.get(), 0.2)
                except TimeoutError:
                    continue
                kind = item["type"]
                if kind == "fatal":
                    failed = item["data"]
                    continue
                if kind == "say":
                    if speaking != item["id"]:
                        if speaking:
                            yield encode(TextMessageEndEvent(message_id=speaking))
                        speaking = item["id"]
                        yield encode(TextMessageStartEvent(message_id=speaking, role="assistant"))
                    yield encode(TextMessageContentEvent(message_id=speaking, delta=item["data"]))
                    continue
                if kind == "simulation":
                    if locked and item.get("kind") != "reaction":
                        continue  # never cover a reaction animation
                    locked = locked or item.get("kind") == "reaction"
                yield encode(CustomEvent(name=kind, value=item["data"]))
            if speaking:
                yield encode(TextMessageEndEvent(message_id=speaking))
            if failed:
                yield encode(RunErrorEvent(message=failed))
            else:
                yield encode(RunFinishedEvent(thread_id=session, run_id=run.run_id))
        finally:
            for task in tasks:
                task.cancel()

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})