# Chalkboard Tutor

An AI tutor for physics, maths, chemistry and engineering. It explains one worked example at a time, writes on a board, and draws interactive simulations while it teaches.

## Features

- **Ask your way:** type, speak into the microphone, or upload a picture of a question.
- **Board working:** equations are written out step by step.
- **2D and 3D simulations:** with sliders to change the values. The tutor can move them and highlight parts while explaining.
- **Chemistry:** 3D molecules, salts shown as ions, and balanced reaction animations.
- **Practice:** tap-to-answer quizzes and input panels.
- **Maths checking:** calculations can be run in Python in a safe, separate sandbox.
- **Extras:** save notes, light and dark themes, text size controls and read-aloud.

## How it works

| Part | Job |
| --- | --- |
| Tutor agent | Teaches, asks questions and controls what is on screen |
| Illustrator agent | Draws the simulation while the tutor keeps explaining |
| Drawing check | Looks at a screenshot of a drawing for visible mistakes |

Built with Python, FastAPI, Deep Agents (LangGraph), DeepSeek, Three.js, RDKit, SymPy, E2B and Whisper on Groq.

## What you need

- Python 3.12
- An internet connection
- These API keys:

| Key | Used for |
| --- | --- |
| `DEEPSEEK_API_KEY` | The tutor and illustrator |
| `E2B_API_KEY` | Running Python calculations |
| `GROQ_API_KEY` | Turning speech into text (only needed for the microphone) |

## Run it on your computer

1. Download the project and open a terminal in its folder.
2. Install the requirements:

   ```bash
   pip install -r requirements.txt
   ```

3. Create a file named `.env` containing your keys:

   ```
   DEEPSEEK_API_KEY=your_key
   E2B_API_KEY=your_key
   GROQ_API_KEY=your_key
   ```

4. Build the calculation sandbox (once only):

   ```bash
   python build_template.py
   ```

5. Start the app:

   ```bash
   uvicorn app:app --port 8000
   ```

6. Open <http://localhost:8000> in your browser.

Never upload your `.env` file to GitHub.

## Deploy

- **Vercel:** import the GitHub repository and add the three keys under **Settings → Environment Variables**.
- **Docker:** use the included `Dockerfile`, passing the keys as environment variables.

## Try these

- "A ball is thrown at 20 m/s at 45 degrees. Show me its path."
- "Show dilute sulfuric acid reacting with sodium hydroxide."
- "Show me the 3D structure of methane."
- "Quiz me on Newton's laws."

## Project layout

| File or folder | Contents |
| --- | --- |
| `app.py` | Server and tutor agent |
| `chem.py` | Molecules and reactions |
| `web/` | The web page, 3D toolkit and screen controls |
| `skills/simulation/SKILL.md` | Design rules for the illustrator |
| `ui-src/` | Source for the input panels |
| `agent.py` | Earlier live-voice version, not used by the web app |
| `build_template.py` | Sets up the E2B sandbox |

## Known limitations

- Lessons are not saved. Refreshing the page or restarting the server loses the tutor's memory.
- There are no user accounts or usage limits, so anyone with the link can use your API credits.
- Reaction animations show that atoms are conserved, not the true reaction mechanism.
- Voice input is set to English.
- AI explanations and drawings can be wrong, so check important answers.