# Creates a private GitHub repository and pushes the Chalkboard tutor to it.
# Run from this folder:   powershell -ExecutionPolicy Bypass -File .\push.ps1
param([string]$Name = "chalkboard-tutor")
Set-Location $PSScriptRoot

function Stop-With($message) { Write-Host $message -ForegroundColor Red; exit 1 }

foreach ($tool in "git", "gh") {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Stop-With "$tool is not installed. Run: winget install --id $(if ($tool -eq 'git') {'Git.Git'} else {'GitHub.cli'})   then open a new terminal."
    }
}

# 1. Put downloaded files where the app expects them
$places = @{ "index.html" = "web"; "kit3d.js" = "web"; "bridge.js" = "web"; "chem.js" = "web"; "ui.bundle.js" = "web"
             "ui.js" = "ui-src"; "package.json" = "ui-src"; "SKILL.md" = "skills/simulation" }
foreach ($file in $places.Keys) {
    if (Test-Path $file) {
        New-Item -ItemType Directory -Force $places[$file] | Out-Null
        Move-Item -Force $file (Join-Path $places[$file] $file)
    }
}

# 2. Small files that browsers often rename on download
if (-not (Test-Path .gitignore))      { Set-Content .gitignore ".env", ".env.*", "!.env.example", "__pycache__/", "*.pyc", ".venv/", ".vercel/", "node_modules/" -Encoding ascii }
if (-not (Test-Path .python-version)) { Set-Content .python-version "3.12" -Encoding ascii }
if (-not (Test-Path .env.example))    { Set-Content .env.example "DEEPSEEK_API_KEY=", "E2B_API_KEY=" -Encoding ascii }

# 3. Check nothing is missing
$files = "app.py", "chem.py", "requirements.txt", ".python-version", ".gitignore", ".env.example",
         "web/index.html", "web/kit3d.js", "web/bridge.js", "web/chem.js",
         "web/ui.bundle.js", "ui-src/ui.js", "ui-src/package.json", "skills/simulation/SKILL.md"
$missing = $files | Where-Object { -not (Test-Path $_) }
if ($missing) { Stop-With "Missing files: $($missing -join ', ')" }
$files += "Dockerfile", ".dockerignore" | Where-Object { Test-Path $_ }

# 4. Sign in to GitHub (opens the browser the first time)
gh auth status *> $null
if ($LASTEXITCODE -ne 0) { gh auth login --web --git-protocol https; if ($LASTEXITCODE -ne 0) { Stop-With "GitHub sign-in failed." } }
gh auth setup-git

# 5. Commit only the project files, so keys and stray files stay on your machine
if (-not (Test-Path .git)) { git init -b main | Out-Null }
if (-not (git config user.name))  { git config user.name (gh api user --jq .login) }
if (-not (git config user.email)) { $id = gh api user --jq .id; $login = gh api user --jq .login; git config user.email "$id+$login@users.noreply.github.com" }
if (git ls-files .env) { Stop-With ".env is already tracked by git. Run: git rm --cached .env" }
git add -- $files
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { git commit -m "Chalkboard tutor: chat layout, AG-UI and A2UI"; if ($LASTEXITCODE -ne 0) { Stop-With "Commit failed." } }
git branch -M main

# 6. Create the repository and push
if (git remote | Where-Object { $_ -eq "origin" }) {
    git push -u origin main
} else {
    gh repo create $Name --private --source . --remote origin --push
}
if ($LASTEXITCODE -ne 0) { Stop-With "Push failed. If '$Name' already exists, run again with: -Name another-name" }
Write-Host "Done." -ForegroundColor Green
gh repo view --json url --jq .url
