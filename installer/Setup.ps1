# تجهيز الجهاز وتثبيت POS System بدون إنترنت.
# يشغَّل عبر Setup.bat. لا يحتاج صلاحيات أدمن إلا لتثبيت WebView2 (تظهر نافذة موافقة ويندوز مرة واحدة).
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$docs = [Environment]::GetFolderPath('MyDocuments')
$appRoot = Join-Path $docs 'POS System'
$results = New-Object System.Collections.ArrayList
$script:fatal = $false

function Add-Result($id, $label, $status, $detail) {
    [void]$results.Add([pscustomobject]@{ Id = $id; Label = $label; Status = $status; Detail = $detail })
    Write-Host ("[{0}] {1}: {2}" -f $status, $id, $detail)
}

function Run-Step($id, $label, [scriptblock]$body) {
    if ($script:fatal) { Add-Result $id $label 'SKIP' 'skipped'; return }
    try {
        $r = & $body
        Add-Result $id $label $r[0] $r[1]
        if ($r[0] -eq 'FAIL') { $script:fatal = $true }
    } catch {
        Add-Result $id $label 'FAIL' $_.Exception.Message
        $script:fatal = $true
    }
}

function Get-WebView2Version {
    $guid = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
    $paths = @(
        "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$guid",
        "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$guid",
        "HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$guid"
    )
    foreach ($p in $paths) {
        $item = Get-ItemProperty -Path $p -Name pv -ErrorAction SilentlyContinue
        if ($item -and $item.pv -and $item.pv -ne '0.0.0.0') { return $item.pv }
    }
    return $null
}

Run-Step 'windows' 'نظام التشغيل' {
    $v = [Environment]::OSVersion.Version
    if (-not [Environment]::Is64BitOperatingSystem) { return @('FAIL', 'النظام 32 بت وغير مدعوم') }
    if ($v.Major -lt 10) { return @('FAIL', "إصدار ويندوز قديم ($v)، المطلوب ويندوز 10 أو 11") }
    return @('OK', "ويندوز $($v.Major) إصدار $($v.Build)")
}

Run-Step 'disk' 'مساحة القرص' {
    $drive = $env:SystemDrive.TrimEnd(':')
    $freeGb = [math]::Round((Get-PSDrive -Name $drive).Free / 1GB, 1)
    if ($freeGb -lt 1) { return @('FAIL', "المساحة الحرة $freeGb جيجا فقط") }
    return @('OK', "المساحة الحرة $freeGb جيجا")
}

Run-Step 'webview2' 'مكوّن العرض WebView2' {
    $ver = Get-WebView2Version
    if ($ver) { return @('OK', "مثبّت بالفعل (إصدار $ver)") }
    $installer = Join-Path $here 'MicrosoftEdgeWebView2RuntimeInstallerX64.exe'
    if (-not (Test-Path $installer)) { return @('FAIL', 'ملف مثبّت WebView2 غير موجود بجوار السكربت') }
    Write-Host 'Installing WebView2 (approve the Windows prompt)...'
    $p = Start-Process -FilePath $installer -ArgumentList '/silent', '/install' -Verb RunAs -Wait -PassThru
    $ver = Get-WebView2Version
    if (-not $ver) { return @('FAIL', "لم يكتمل تثبيت WebView2 (الكود $($p.ExitCode)). تأكد من الموافقة على نافذة ويندوز") }
    return @('OK', "تم تثبيته (إصدار $ver)")
}

Run-Step 'app' 'تثبيت البرنامج' {
    $setup = Get-ChildItem -Path $here -Filter 'POS-System_*_x64-setup.exe' | Select-Object -First 1
    if (-not $setup) { return @('FAIL', 'ملف تثبيت البرنامج غير موجود بجوار السكربت') }
    Write-Host "Installing $($setup.Name) ..."
    $p = Start-Process -FilePath $setup.FullName -ArgumentList '/S' -Wait -PassThru
    $exe = Join-Path $env:LOCALAPPDATA 'POS System\pos-system.exe'
    if ($p.ExitCode -ne 0) { return @('FAIL', "فشل التثبيت (الكود $($p.ExitCode))") }
    if (-not (Test-Path $exe)) { return @('WARN', 'اكتمل التثبيت لكن لم أجد البرنامج في المسار المتوقع') }
    return @('OK', "تم التثبيت في $exe")
}

Run-Step 'folders' 'مجلد البرنامج في المستندات' {
    foreach ($sub in @('Backups', 'Reports')) {
        New-Item -ItemType Directory -Force -Path (Join-Path $appRoot $sub) | Out-Null
    }
    return @('OK', $appRoot)
}

Run-Step 'printers' 'الطابعات' {
    $names = @()
    try { $names = @(Get-Printer -ErrorAction Stop | ForEach-Object { $_.Name }) } catch { $names = @() }
    if ($names.Count -eq 0) { return @('INFO', 'لا توجد طابعات مثبّتة. ثبّت تعريف الطابعة من الفني قبل الاستخدام') }
    return @('INFO', ($names -join ' | '))
}

$failed = @($results | Where-Object { $_.Status -eq 'FAIL' })
$lines = New-Object System.Collections.ArrayList
[void]$lines.Add('تقرير تجهيز الجهاز - POS System')
[void]$lines.Add((Get-Date -Format 'yyyy-MM-dd HH:mm'))
[void]$lines.Add('')
foreach ($r in $results) { [void]$lines.Add(('{0,-5} {1}: {2}' -f $r.Status, $r.Label, $r.Detail)) }
New-Item -ItemType Directory -Force -Path $appRoot | Out-Null
$report = Join-Path $appRoot 'setup-report.txt'
$lines | Set-Content -Path $report -Encoding UTF8

if ($failed.Count -eq 0) {
    $msg = "تم تجهيز الجهاز وتثبيت البرنامج بنجاح.`nافتح البرنامج من قائمة ابدأ (POS System).`nالتقرير: $report"
    $icon = [System.Windows.Forms.MessageBoxIcon]::Information
} else {
    $msg = "تعذر إكمال التجهيز:`n" + (($failed | ForEach-Object { '- ' + $_.Label + ': ' + $_.Detail }) -join "`n") + "`nالتقرير: $report"
    $icon = [System.Windows.Forms.MessageBoxIcon]::Error
}
$opts = [System.Windows.Forms.MessageBoxOptions]'RtlReading,RightAlign'
[void][System.Windows.Forms.MessageBox]::Show($msg, 'POS System', [System.Windows.Forms.MessageBoxButtons]::OK, $icon, [System.Windows.Forms.MessageBoxDefaultButton]::Button1, $opts)
Start-Process notepad.exe $report
if ($failed.Count -eq 0) { exit 0 } else { exit 1 }
