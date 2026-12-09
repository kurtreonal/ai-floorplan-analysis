param([string]$InputFolder,[string]$OutputFolder,[string]$Filter='*.docx')
$ErrorActionPreference='Stop'
$inputFull=(Resolve-Path -LiteralPath $InputFolder).Path
New-Item -ItemType Directory -Path $OutputFolder -Force | Out-Null
$outputFull=(Resolve-Path -LiteralPath $OutputFolder).Path
$word=$null
try {
  $word=New-Object -ComObject Word.Application
  $word.Visible=$false
  $word.DisplayAlerts=0
  $word.AutomationSecurity=3
  foreach($file in Get-ChildItem -LiteralPath $inputFull -File -Filter $Filter) {
    $doc=$null
    try {
      $doc=$word.Documents.Open($file.FullName,$false,$true,$false)
      $pdf=Join-Path $outputFull ($file.BaseName+'.pdf')
      $doc.ExportAsFixedFormat($pdf,17)
      Write-Output ($file.Name+': '+$doc.ComputeStatistics(2)+' pages')
    } finally {
      if($null -ne $doc) { $doc.Close(0); [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($doc) }
    }
  }
} finally {
  if($null -ne $word) { $word.Quit(); [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($word) }
}
