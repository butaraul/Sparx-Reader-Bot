Sparx × DeepSeek Bridge 1.0

What it does
- Reads and stores each Sparx story page at a fixed 4000 WPM (you still turn pages yourself).
- Extracts the current multiple-choice question and all five options.
- Opens or uses a signed-in DeepSeek chat tab and submits the entire saved story and question.
- Returns DeepSeek's answer letter and short explanation to the Sparx floating panel.
- Does not submit an answer to Sparx or bypass DeepSeek usage limits.
- No API key, local server, or Roblox Studio bridge is needed. Story text is sent to the DeepSeek website.

Installation
1. Extract the ZIP into a folder.
2. Open chrome://extensions in Chrome or Helium or your Chrome based browser (**MUST BE CHROME BASED**)
3. Enable Developer mode > Load unpacked > select this folder.
4. Disable previous Sparx solver extensions to avoid overlapping controls.
5. Visit https://chat.deepseek.com and sign in normally.
6. Visit https://reader.sparx-learning.com and reload the page.
7. Click Read Story on each story page; the reading speed is fixed at 4000 WPM.
8. Click Check Q&A on the question page to confirm all five choices.
9. Click Get Answer. Keep the DeepSeek tab open while it replies.

Troubleshooting
- If DeepSeek's chat page changes, selectors in deepseek.js may need updating.
- If a question isn't detected, Check Q&A shows what was extracted rather than silently guessing.
- The story persists within a task using Chrome local storage; click Clear Story for a new task.
- The extension is a working prototype, not verified against a live authenticated DeepSeek account.

Source reference and credit
Architecture inspired by ZeroScript (https://github.com/peyton2065/ZeroScript), especially its DeepSeek DOM provider and browser-extension messaging approach. The new Sparx extension is independently written; it does not bundle or reproduce ZeroScript source code. ZeroScript is GPL-3.0 licensed.

Tests
- JavaScript syntax checks (Node.js)
- Headless Chromium simulated Sparx passage, question extraction, answer display
- Headless Chromium simulated DeepSeek composer and answer retrieval
- Live authenticated DeepSeek and Sparx not tested.

v1.0.1 fix: DeepSeek's send control can be a DIV with role="button" rather
than an HTML BUTTON. The extension now detects both, waits for the control to
become enabled, and avoids obvious Stop/Search/DeepThink controls.
Validated with headless Chromium tests for both DIV and BUTTON send controls.
Live signed-in DeepSeek is not accessible in this test environment.
