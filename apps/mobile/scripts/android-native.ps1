param(
    [switch]$GenerateOnly,
    [ValidateSet('Preview')][string]$Variant = 'Preview',
    [ValidateSet('arm64-v8a')][string]$Architecture = 'arm64-v8a',
    [string]$JavaRoot = $env:JAVA_HOME,
    [string]$SdkRoot = $env:ANDROID_HOME,
    [string]$GradleCache = $env:GRADLE_USER_HOME,
    [string]$BuildRoot = 'D:/scapk'
)
$ErrorActionPreference = 'Stop'
if (!$JavaRoot -and (Test-Path -LiteralPath 'D:/SaharaCareAndroidTools/android-studio/jbr')) { $JavaRoot = 'D:/SaharaCareAndroidTools/android-studio/jbr' }
if (!$SdkRoot -and (Test-Path -LiteralPath 'D:/SaharaCareAndroidTools/sdk')) { $SdkRoot = 'D:/SaharaCareAndroidTools/sdk' }
if (!$GradleCache -and (Test-Path -LiteralPath 'D:/SaharaCareAndroidTools/gradle-cache')) { $GradleCache = 'D:/SaharaCareAndroidTools/gradle-cache' }
$savedEnvironment = @{}
foreach ($setting in @('CI','JAVA_HOME','ANDROID_HOME','ANDROID_SDK_ROOT','GRADLE_USER_HOME')) { $savedEnvironment[$setting] = [Environment]::GetEnvironmentVariable($setting, 'Process') }
$nativeSource = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (!$GenerateOnly) {
    # A SUBST drive alone is insufficient: React Native codegen canonicalizes
    # dependency paths and rejects mixed Z:/C: roots. Compile an isolated copy.
    if (!(Test-Path -LiteralPath $BuildRoot)) { New-Item -ItemType Directory -Path $BuildRoot | Out-Null }
    $resolvedBuildRoot = (Resolve-Path -LiteralPath $BuildRoot).Path
    if ($resolvedBuildRoot -match '[^\x00-\x7F]') { throw 'BuildRoot must use an ASCII-only path.' }
    $nativeStage = Join-Path $resolvedBuildRoot ([guid]::NewGuid().ToString('N').Substring(0,8))
    New-Item -ItemType Directory -Path $nativeStage | Out-Null
    robocopy.exe $nativeSource $nativeStage /E /XJ /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD (Join-Path $nativeSource 'android') (Join-Path $nativeSource 'ios') (Join-Path $nativeSource 'dist') (Join-Path $nativeSource '.expo') (Join-Path $nativeSource 'artifacts')
    if ($LASTEXITCODE -gt 7) { throw 'Native build staging failed; original sources were not changed.' }
    $pushedStage = $false
    try {
        Push-Location $nativeStage
        $pushedStage = $true
        $env:CI = '1'
        if ($JavaRoot) { $env:JAVA_HOME = $JavaRoot }
        if ($SdkRoot) { $env:ANDROID_HOME = $SdkRoot; $env:ANDROID_SDK_ROOT = $SdkRoot }
        if ($GradleCache) { $env:GRADLE_USER_HOME = $GradleCache }
        node scripts/preflight.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Android build prerequisites are missing.' }
        node node_modules/expo/bin/cli prebuild --platform android --no-install
        if ($LASTEXITCODE -ne 0) { throw 'Native generation failed in the isolated build directory.' }
        node -e "if(require('./package.json').dependencies.saharacare)process.exit(1)"
        if ($LASTEXITCODE -ne 0) { throw 'Unexpected web-project dependency in the native app.' }
        Push-Location android
        try {
            .\gradlew.bat "assemble$Variant" "-PreactNativeArchitectures=$Architecture" '-Pkotlin.compiler.execution.strategy=in-process' --max-workers=2 --console=plain
            if ($LASTEXITCODE -ne 0) { throw "Android APK compilation failed. Build copy retained at $nativeStage" }
        } finally { Pop-Location }
        $variantFolder = $Variant.ToLowerInvariant()
        $builtApk = Join-Path $nativeStage "android/app/build/outputs/apk/$variantFolder/app-$variantFolder.apk"
        if (!(Test-Path -LiteralPath $builtApk)) { throw 'Gradle finished without the expected APK artifact.' }
        & (Join-Path $nativeSource 'scripts/verify-apk.ps1') -ApkPath $builtApk -SdkRoot $SdkRoot -JavaRoot $JavaRoot
        $artifactRoot = Join-Path $nativeSource 'artifacts'
        if (!(Test-Path -LiteralPath $artifactRoot)) { New-Item -ItemType Directory -Path $artifactRoot | Out-Null }
        $artifactPath = Join-Path $artifactRoot "SaharaCare-$variantFolder-$Architecture.apk"
        if (Test-Path -LiteralPath $artifactPath) {
            $previousArtifact = Join-Path $artifactRoot ("previous-$([guid]::NewGuid().ToString('N').Substring(0,8))-$variantFolder-$Architecture.apk")
            Copy-Item -LiteralPath $artifactPath -Destination $previousArtifact
        }
        Copy-Item -LiteralPath $builtApk -Destination $artifactPath
        Write-Output "APK OUTPUT: $artifactPath"
        Write-Output "BUILD DIRECTORY: $nativeStage"
    } finally {
        if ($pushedStage) { Pop-Location }
        foreach ($setting in $savedEnvironment.Keys) { [Environment]::SetEnvironmentVariable($setting, $savedEnvironment[$setting], 'Process') }
    }
    exit
}
$nativeRepo = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$nativeDrive = @('Z', 'Y', 'X') | Where-Object { !(Get-PSDrive -Name $_ -ErrorAction SilentlyContinue) } | Select-Object -First 1
if (!$nativeDrive) { throw 'No free temporary drive letter. Use an ASCII checkout path for the Android build.' }
# Expo's template generation failed on this checkout's Unicode Windows path.
# Map the repo, not the app to the drive root (Expo walks parent package.jsons).
subst.exe "${nativeDrive}:" $nativeRepo
if ($LASTEXITCODE -ne 0) { throw 'Could not create temporary ASCII path mapping.' }
$pushed = $false
try {
    Push-Location "${nativeDrive}:\apps\mobile"
    $pushed = $true
    $env:CI = '1'
    if ($JavaRoot) { $env:JAVA_HOME = $JavaRoot }
    if ($SdkRoot) { $env:ANDROID_HOME = $SdkRoot; $env:ANDROID_SDK_ROOT = $SdkRoot }
    if ($GradleCache) { $env:GRADLE_USER_HOME = $GradleCache }
    node node_modules/expo/bin/cli prebuild --platform android --no-install
    if ($LASTEXITCODE -ne 0) { throw 'Native generation failed.' }
    node -e "if(require('./package.json').dependencies.saharacare)process.exit(1)"
    if ($LASTEXITCODE -ne 0) { throw 'Unexpected web-project dependency in native app; refusing to build.' }
} finally {
    if ($pushed) { Pop-Location }
    subst.exe "${nativeDrive}:" /D
    foreach ($setting in $savedEnvironment.Keys) { [Environment]::SetEnvironmentVariable($setting, $savedEnvironment[$setting], 'Process') }
}
