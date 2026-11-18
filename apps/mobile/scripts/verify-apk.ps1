param(
    [Parameter(Mandatory=$true)][string]$ApkPath,
    [string]$SdkRoot = 'D:/SaharaCareAndroidTools/sdk',
    [string]$JavaRoot = 'D:/SaharaCareAndroidTools/android-studio/jbr'
)
$ErrorActionPreference = 'Stop'
$apk = (Resolve-Path -LiteralPath $ApkPath).Path
$tools = Join-Path $SdkRoot 'build-tools/37.0.0'
$oldJava = $env:JAVA_HOME
try {
    $env:JAVA_HOME = $JavaRoot
    & (Join-Path $tools 'apksigner.bat') verify --verbose --print-certs $apk
    if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
    $badging = & (Join-Path $tools 'aapt2.exe') dump badging $apk
    if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect APK manifest.' }
    $badging | Select-String "^package:|^minSdkVersion:|^sdkVersion:|^targetSdkVersion:|^application-label:|^native-code:"
    if ($badging -match '^application-debuggable') { throw 'Standalone preview must not be debuggable or depend on Metro.' }
    $alignment = & (Join-Path $tools 'zipalign.exe') -c -P 16 -v 4 $apk
    if ($LASTEXITCODE -ne 0) { $alignment | Select-Object -Last 8; throw 'APK ZIP/native-library alignment verification failed.' }
    Write-Output 'PASS APK signature, manifest and ZIP/native-library alignment'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [System.IO.Compression.ZipFile]::OpenRead($apk)
    try {
        $bundle = $archive.GetEntry('assets/index.android.bundle')
        if (!$bundle -or $bundle.Length -lt 10000) { throw 'Standalone native JavaScript bundle is missing.' }
        if (!($archive.Entries | Where-Object FullName -eq 'lib/arm64-v8a/libreactnative.so')) { throw 'Native ARM64 React runtime is missing.' }
        foreach ($library in ($archive.Entries | Where-Object { $_.FullName -like 'lib/arm64-v8a/*.so' })) {
            $elfStream = $library.Open()
            $reader = New-Object System.IO.BinaryReader($elfStream)
            try { $elf = $reader.ReadBytes(65536) } finally { $reader.Dispose(); $elfStream.Dispose() }
            if ($elf.Length -lt 64 -or $elf[0] -ne 127 -or $elf[1] -ne 69 -or $elf[2] -ne 76 -or $elf[3] -ne 70 -or $elf[4] -ne 2 -or $elf[5] -ne 1) { throw 'Unexpected native ELF format.' }
            $headerOffset = [BitConverter]::ToUInt64($elf,32)
            $headerSize = [BitConverter]::ToUInt16($elf,54)
            $headerCount = [BitConverter]::ToUInt16($elf,56)
            if ($headerSize -lt 56 -or $headerOffset + $headerSize * $headerCount -gt $elf.Length) { throw 'Invalid ELF program headers.' }
            for ($index=0; $index -lt $headerCount; $index++) {
                $offset = [int]($headerOffset + $index * $headerSize)
                if ([BitConverter]::ToUInt32($elf,$offset) -eq 1) {
                    $pageAlignment = [BitConverter]::ToUInt64($elf,$offset+48)
                    $fileOffset = [BitConverter]::ToUInt64($elf,$offset+8)
                    $virtualAddress = [BitConverter]::ToUInt64($elf,$offset+16)
                    if ($pageAlignment -lt 16384 -or ($virtualAddress % 16384) -ne ($fileOffset % 16384)) { throw "Native library lacks 16 KB ELF alignment: $($library.Name)" }
                }
            }
        }
        Write-Output 'PASS all ARM64 native ELF LOAD segments support 16 KB page alignment (static check)'
        $stream = $bundle.Open()
        $memory = New-Object System.IO.MemoryStream
        try { $stream.CopyTo($memory); $text = [System.Text.Encoding]::GetEncoding(28591).GetString($memory.ToArray()) } finally { $stream.Dispose(); $memory.Dispose() }
        $repoEnv = Join-Path $PSScriptRoot '../../../.env.local'
        if (Test-Path -LiteralPath $repoEnv) {
            foreach ($line in (Get-Content -LiteralPath $repoEnv)) {
                if ($line -match '^(SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|GEMINI_API_KEY|CRON_SECRET|VAPID_PRIVATE_KEY)=(.*)$') {
                    $value = $Matches[2].Trim().Trim('"').Trim("'")
                    if ($value.Length -ge 8 -and $text.Contains($value)) { throw 'A server credential was detected in the native bundle. Do not distribute this APK.' }
                }
            }
            Write-Output 'PASS configured server credentials absent from bundled native JavaScript (values not printed)'
        } else { Write-Output 'NOT RUN server-credential comparison: root configuration file unavailable' }
        Write-Output 'PASS bundled native interface and ARM64 runtime are present; no Metro server required'
    } finally { $archive.Dispose() }
    Get-FileHash -LiteralPath $apk -Algorithm SHA256 | Select-Object Algorithm,Hash,Path
} finally { $env:JAVA_HOME = $oldJava }
