# Creates a private GitHub repository and pushes the Chalkboard tutor to it.
# Run from this folder:
# powershell -ExecutionPolicy Bypass -File .\push.ps1

param([string]$Name = "chalkboard-tutor")
Set-Location $PSScriptRoot

function Stop-With($message) {
    Write-Host $message -ForegroundColor Red
    exit 1
}

# 1. Check required tools.
foreach ($tool in "git", "gh") {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        $install = switch ($tool) {
            "git"  { "winget install --id Git.Git" }
            "gh"   { "winget install --id GitHub.cli" }
            "node" { "Install the current Node.js LTS release from https://nodejs.org/" }
            "npm"  { "Reinstall Node.js LTS from https://nodejs.org/ (npm is included)." }
        }
        Stop-With "$tool is not installed. $install, then open a new terminal."
    }
}

# 2. Put downloaded source files where the app expects them.
# ui.bundle.js is deliberately NOT moved here: it is generated from ui-src/ui.js.
$places = @{
    "index.html"  = "web"
    "kit3d.js"    = "web"
    "bridge.js"   = "web"
    "chem.js"     = "web"
    "ui.js"       = "ui-src"
    "package.json" = "ui-src"
    "SKILL.md"    = "skills/simulation"
}

foreach ($file in $places.Keys) {
    if (Test-Path $file) {
        New-Item -ItemType Directory -Force $places[$file] | Out-Null
        Move-Item -Force $file (Join-Path $places[$file] $file)
    }
}

# 3. Create small configuration files only when they do not already exist.
if (-not (Test-Path .gitignore)) {
    Set-Content .gitignore ".env", ".env.*", "!.env.example", "__pycache__/", "*.pyc", ".venv/", ".vercel/", "node_modules/" -Encoding ascii
}
if (-not (Test-Path .python-version)) {
    Set-Content .python-version "3.12" -Encoding ascii
}
if (-not (Test-Path .env.example)) {
    Set-Content .env.example "DEEPSEEK_API_KEY=", "E2B_API_KEY=" -Encoding ascii
}

# 4. Build the browser bundle locally when Node.js is available.
# If this machine has no Node.js/npm, GitHub Actions builds it remotely after push.
# This also supports source changes made from a phone.
if ((Get-Command node -ErrorAction SilentlyContinue) -and
    (Get-Command npm -ErrorAction SilentlyContinue)) {
    if (-not (Test-Path "ui-src/package.json") -or -not (Test-Path "ui-src/ui.js")) {
        Stop-With "Missing ui-src/package.json or ui-src/ui.js; cannot build the frontend bundle."
    }

    Write-Host "Installing frontend dependencies..." -ForegroundColor Cyan
    Push-Location "ui-src"
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) {
        Pop-Location
        Stop-With "npm install failed."
    }

    Write-Host "Building web/ui.bundle.js..." -ForegroundColor Cyan
    npm run build
    $buildExitCode = $LASTEXITCODE
    Pop-Location

    if ($buildExitCode -ne 0 -or -not (Test-Path "web/ui.bundle.js")) {
        Stop-With "Frontend build failed."
    }
    Write-Host "Frontend bundle generated: web/ui.bundle.js" -ForegroundColor Green
} else {
    Write-Host "Node.js/npm not found. Skipping local build; GitHub Actions will generate web/ui.bundle.js after push." -ForegroundColor Yellow
}

# 5. Check required project files.
# SKILL.md is only checked for existence; this script does not edit its contents.
$files = @(
    "app.py",
    "chem.py",
    "requirements.txt",
    ".python-version",
    ".gitignore",
    ".env.example",
    "web/index.html",
    "web/kit3d.js",
    "web/bridge.js",
    "web/chem.js",
    "ui-src/ui.js",
    "ui-src/package.json",
    "skills/simulation/SKILL.md"
)

$missing = $files | Where-Object { -not (Test-Path $_) }
if ($missing) {
    Stop-With "Missing files: $($missing -join ', ')"
}

if (Test-Path "web/ui.bundle.js") {
    $files += "web/ui.bundle.js"
}

foreach ($optionalFile in @("Dockerfile", ".dockerignore")) {
    if (Test-Path $optionalFile) {
        $files += $optionalFile
    }
}

# 6. Sign in to GitHub (opens the browser the first time).
gh auth status *> $null
if ($LASTEXITCODE -ne 0) {
    gh auth login --web --git-protocol https
    if ($LASTEXITCODE -ne 0) {
        Stop-With "GitHub sign-in failed."
    }
}
gh auth setup-git

# 7. Commit only the project files, so keys and stray files stay on your machine.
if (-not (Test-Path .git)) {
    git init -b main | Out-Null
}
if (-not (git config user.name)) {
    git config user.name (gh api user --jq .login)
}
if (-not (git config user.email)) {
    $id = gh api user --jq .id
    $login = gh api user --jq .login
    git config user.email "$id+$login@users.noreply.github.com"
}
if (git ls-files .env) {
    Stop-With ".env is already tracked by git. Run: git rm --cached .env"
}

git add -- $files
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) {
    git commit -m "Chalkboard tutor: chat layout, AG-UI and A2UI"
    if ($LASTEXITCODE -ne 0) {
        Stop-With "Commit failed."
    }
}
git branch -M main

# 8. Create the private repository and push.
if (git remote | Where-Object { $_ -eq "origin" }) {
    git push -u origin main
} else {
    gh repo create $Name --private --source . --remote origin --push
}
if ($LASTEXITCODE -ne 0) {
    Stop-With "Push failed. If '$Name' already exists, run again with: -Name another-name"
}

Write-Host "Done." -ForegroundColor Green
gh repo view --json url --jq .url
