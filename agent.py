import asyncio, base64, json, os, uuid
from dotenv import load_dotenv
from deepagents import create_deep_agent
from e2b import Sandbox
from langchain_openai import ChatOpenAI
from langgraph.checkpoint.memory import InMemorySaver
from livekit.agents import Agent, AgentServer, AgentSession, JobContext, cli
from livekit.plugins import deepgram, openai, silero

load_dotenv()
MODEL = "deepseek-flash"  # DeepSeek V4.1 Flash: newest, and reads images
BASE = "https://api.deepseek.com"
KEY = os.environ["DEEPSEEK_API_KEY"]

def model(thinking):
    return ChatOpenAI(model=MODEL, base_url=BASE, api_key=KEY, extra_body={
        "thinking": {"type": "enabled" if thinking else "disabled"}})

PROMPT = """You are a warm, patient tutor in a live voice lesson.
Speak in short plain sentences, with no symbols or markdown: your words are read aloud.
Put all working and equations on the board with write_board (LaTeX between $ signs).
Use show_simulation whenever seeing it helps, and call it again to change it.
Check numbers with run_python. Teach one step, then ask the student a question."""

SIM = """Return only one complete HTML file, no explanation. An accurate, interactive
educational simulation on a canvas or SVG, plain JavaScript, no external files.
Label angles, forces and values. Add play, pause, reset and useful sliders.
Fit any screen size. Dark green background, chalk-coloured lines."""

server = AgentServer()

@server.rtc_session(agent_name="tutor")
async def lesson(ctx: JobContext):
    await ctx.connect()
    me = ctx.room.local_participant
    paper = []          # images waiting to be read
    last = {"html": ""}  # current simulation, so it can be edited
    jobs = set()

    async def send(topic, data):
        await me.send_text(data, topic=topic)

    async def write_board(lines: list[str]) -> str:
        """Write lines on the student's board."""
        await send("board", json.dumps(lines))
        return "Written."

    async def show_simulation(request: str) -> str:
        """Create or change the simulation. Include all values and labels needed."""
        await send("status", "Drawing the simulation…")
        prompt = request
        if last["html"]:
            prompt += "\n\nCurrent simulation (edit it if relevant):\n" + last["html"]
        reply = await model(True).ainvoke([("system", SIM), ("user", prompt)])
        html = reply.content.strip().removeprefix("```html").removesuffix("```")
        last["html"] = html
        await send("simulation", html)
        await send("status", "")
        return "The simulation is on screen."

    async def run_python(code: str) -> str:
        """Run Python (numpy, scipy, sympy) to check maths. Print the results."""
        def run():
            box = Sandbox.create(template="tutor-sandbox")
            try:
                box.files.write("/home/user/calc.py", code)
                return box.commands.run("python /home/user/calc.py", timeout=30).stdout
            except Exception as error:
                return f"Error: {error}"
            finally:
                box.kill()
        return await asyncio.to_thread(run)

    brain = create_deep_agent(
        model=model(False), system_prompt=PROMPT,
        tools=[write_board, show_simulation, run_python],
        checkpointer=InMemorySaver())
    config = {"configurable": {"thread_id": uuid.uuid4().hex}}

    class Tutor(Agent):
        async def llm_node(self, chat_ctx, tools, model_settings):
            said = next(i.text_content for i in reversed(chat_ctx.items)
                        if i.type == "message" and i.role == "user")
            content = [{"type": "text", "text": said or "Look at this."}]
            content += [{"type": "image_url", "image_url": {"url": u}} for u in paper]
            paper.clear()
            async for chunk, meta in brain.astream(
                    {"messages": [{"role": "user", "content": content}]},
                    config, stream_mode="messages"):
                # speak only the tutor's words, never tool output or code
                if meta.get("langgraph_node") == "model" and isinstance(chunk.content, str) and chunk.content:
                    yield chunk.content

    session = AgentSession(
        vad=silero.VAD.load(),
        stt=deepgram.STT(model="nova-3", language="en"),
        llm=openai.LLM(model=MODEL, base_url=BASE, api_key=KEY),  # replies come from llm_node
        tts=deepgram.TTS(model="aura-2-thalia-en"))

    async def take_paper(reader, identity):
        data = b"".join([c async for c in reader])
        url = f"data:{reader.info.mime_type};base64,{base64.b64encode(data).decode()}"
        paper.append(url)
        session.interrupt()
        session.generate_reply(user_input="I've handed you a picture. Please look at it.")

    def on_paper(reader, identity):
        task = asyncio.create_task(take_paper(reader, identity))
        jobs.add(task)
        task.add_done_callback(jobs.discard)

    ctx.room.register_byte_stream_handler("paper", on_paper)
    await session.start(room=ctx.room, agent=Tutor(instructions=PROMPT))
    session.say("Hello! What are we learning today?")

if __name__ == "__main__":
    cli.run_app(server)