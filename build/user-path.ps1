# Adds a folder to the current user's PATH, or takes it out. Run by the installer and uninstaller.
# The value is read unexpanded and written back with its original type, so that entries such as
# %USERPROFILE%\bin survive.
param(
  [Parameter(Mandatory = $true)][ValidateSet('add', 'remove')][string]$Action,
  [Parameter(Mandatory = $true)][string]$Dir,
  [string]$KeyPath = 'Environment'
)
$ErrorActionPreference = 'Stop'

$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($KeyPath)
try {
  $exists = $key.GetValueNames() -contains 'Path'
  $value = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
  $kind = if ($exists) { $key.GetValueKind('Path') } else { 'ExpandString' }
  $wanted = $Dir.TrimEnd('\')
  $parts = @($value -split ';' | Where-Object { $_ -ne '' -and $_.TrimEnd('\') -ne $wanted })
  if ($Action -eq 'add') { $parts += $wanted }
  $key.SetValue('Path', ($parts -join ';'), $kind)
} finally {
  $key.Close()
}
