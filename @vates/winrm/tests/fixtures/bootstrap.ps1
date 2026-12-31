$ProgressPreference = 'SilentlyContinue'
Invoke-Expression (New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)).ReadToEnd()
