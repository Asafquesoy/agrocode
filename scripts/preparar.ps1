# Prepara una PC con Windows para correr Agrocode en modo desarrollador.
# Lo abre Preparar.bat. Se puede repetir: solo instala lo que falte.
#   -SoloRevisar   dice qué falta, sin instalar ni compilar
param([switch]$SoloRevisar)

$ErrorActionPreference = 'Continue'
$RustVersion = '1.95.0'   # la misma de rust-toolchain.toml
$Root = Split-Path -Parent $PSScriptRoot
$Log = Join-Path $Root 'preparar.log'
Set-Location -LiteralPath $Root

function Write-Step($Text) { Write-Host ''; Write-Host "== $Text" -ForegroundColor Cyan }

function Stop-Setup($Text) {
    Write-Host ''
    Write-Host "X  $Text" -ForegroundColor Red
    exit 1
}

# Lo recién instalado no aparece en el PATH de esta ventana hasta releerlo.
function Update-Path {
    $parts = @(
        [Environment]::GetEnvironmentVariable('Path', 'Machine'),
        [Environment]::GetEnvironmentVariable('Path', 'User'),
        (Join-Path $env:USERPROFILE '.cargo\bin'),
        $env:Path
    )
    $env:Path = ($parts | Where-Object { $_ }) -join ';'
}

function Install-Package($Id, $Name, $Override) {
    Write-Step "Instalando $Name (puede pedir permiso de administrador)"
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        Stop-Setup "Esta PC no tiene winget. Instala 'Instalador de aplicación' desde Microsoft Store y vuelve a ejecutar Preparar.bat."
    }
    $arguments = @('install', '--id', $Id, '--exact', '--source', 'winget', '--accept-source-agreements', '--accept-package-agreements')
    if ($Override) { $arguments += @('--override', $Override) } else { $arguments += '--silent' }
    # El resultado se comprueba después con el doctor, no con el código de salida:
    # winget devuelve error también cuando el paquete ya estaba instalado.
    & winget @arguments | Out-Host
    Update-Path
}

function Test-NodeVersion {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $false }
    $version = (& node -v) -replace '^v', ''
    try { return ([version]$version -ge [version]'22.12.0') } catch { return $false }
}

function Install-Cpp {
    $installer = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer'
    $vswhere = Join-Path $installer 'vswhere.exe'
    $existing = $null
    if (Test-Path -LiteralPath $vswhere) {
        # Solo las ediciones que admiten C++ ('*' incluiría, p. ej., SQL Server Management Studio).
        $products = 'Community', 'Professional', 'Enterprise', 'BuildTools' | ForEach-Object { "Microsoft.VisualStudio.Product.$_" }
        $json = (& $vswhere -products $products -latest -format json -utf8) -join "`n"
        if ($json) { $existing = @($json | ConvertFrom-Json)[0] }
    }
    if (-not $existing) {
        Install-Package 'Microsoft.VisualStudio.2022.BuildTools' 'C++ Build Tools (varios GB, puede tardar)' `
            '--wait --passive --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended'
        return
    }
    # Ya hay un Visual Studio sin C++: winget no agrega componentes, hay que modificarlo.
    Write-Step "Agregando C++ a $($existing.displayName) (pide permiso de administrador)"
    $workload = 'Microsoft.VisualStudio.Workload.NativeDesktop'
    if ($existing.productId -like '*BuildTools') { $workload = 'Microsoft.VisualStudio.Workload.VCTools' }
    $arguments = "modify --installPath `"$($existing.installationPath)`" --add $workload --includeRecommended --passive --norestart"
    try {
        Start-Process -FilePath (Join-Path $installer 'setup.exe') -ArgumentList $arguments -Verb RunAs -Wait -ErrorAction Stop
    } catch {
        Stop-Setup 'No se pudo abrir el instalador de Visual Studio (¿se rechazó el permiso de administrador?).'
    }
}

function Install-Rust {
    if (Get-Command rustup -ErrorAction SilentlyContinue) {
        Write-Step "Descargando Rust $RustVersion"
        & rustup toolchain install $RustVersion --profile minimal | Out-Host
        return
    }
    Install-Package 'Rustlang.Rustup' 'Rust' "-y -q --default-toolchain $RustVersion --profile minimal"
}

# cmd une la salida normal y la de error; en PowerShell 5.1 el error saldría como texto rojo ilegible.
function Invoke-Logged($Command) {
    & cmd.exe /d /c "$Command 2>&1" | ForEach-Object {
        Write-Host $_
        Add-Content -LiteralPath $Log -Value $_ -Encoding UTF8
    }
    return ($LASTEXITCODE -eq 0)
}

# --- Node va primero porque el doctor, que detecta lo demás, corre con Node.
Write-Host 'Preparando esta PC para Agrocode' -ForegroundColor Green
Update-Path

if (-not (Test-NodeVersion)) {
    if ($SoloRevisar) { Stop-Setup 'Falta Node 22.12 o más nuevo.' }
    Install-Package 'OpenJS.NodeJS.LTS' 'Node'
    if (-not (Test-NodeVersion)) {
        Stop-Setup 'Node sigue sin estar listo. Cierra esta ventana, reinicia la PC y vuelve a ejecutar Preparar.bat. Si usas nvm, corre antes: nvm install 24'
    }
}

Write-Step 'Buscando qué falta'
$missing = @(& node scripts/doctor.mjs --missing)
if ($missing.Count -eq 0) { Write-Host 'Las herramientas están completas.' } else { Write-Host "Falta: $($missing -join ', ')" }
if ($SoloRevisar) { exit $missing.Count }

if ($missing -contains 'C++ Build Tools') { Install-Cpp }
if ($missing -contains 'WebView2') { Install-Package 'Microsoft.EdgeWebView2Runtime' 'WebView2' }
if ($missing -contains 'Rust') { Install-Rust }
Update-Path

Write-Step 'Revisión completa'
& node scripts/doctor.mjs
if ($LASTEXITCODE -ne 0) {
    Stop-Setup 'Todavía falta algo. Si se acaba de instalar, reinicia la PC y vuelve a ejecutar Preparar.bat.'
}

Set-Content -LiteralPath $Log -Value "Agrocode - compilación de prueba $(Get-Date -Format s)" -Encoding UTF8
Write-Step 'Compilación de prueba (la primera vez tarda varios minutos)'
if (-not (Invoke-Logged 'npx --no-install vite build')) {
    Stop-Setup "La interfaz no compiló. Comparte con el equipo el archivo $Log"
}
# Mismos parámetros que usa `tauri dev`, así la primera ejecución ya encuentra todo compilado.
if (-not (Invoke-Logged 'cargo build --no-default-features --manifest-path src-tauri\Cargo.toml')) {
    Stop-Setup "La app de Windows no compiló. Comparte con el equipo el archivo $Log"
}

Write-Host ''
Write-Host 'Listo: esta PC puede correr Agrocode.' -ForegroundColor Green
Write-Host 'Abre una terminal nueva en esta carpeta y ejecuta:  npm run tauri dev'
exit 0
