import { useState } from 'react'
import { Button } from '../../components/ui/button.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { fetchProject } from '../../api/projects.js'
import vedLogo from '../../assets/ved-logo.png'
import { pdfReportData } from './pdfReportData.js'

export function PDFExportButton({ projectId, project, planning, estimate, bid = null, decision, subject = 'Bill of materials', label = 'Download the list as PDF', disabled = false }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function download() {
    if (busy) return
    setBusy(true); setError('')
    try {
      const [{ pdf }, { EstimateDocument }, { createElement }, details] = await Promise.all([
        import('@react-pdf/renderer'), import('./EstimateDocument.js'), import('react'),
        project ? Promise.resolve(project) : fetchProject(projectId),
      ])
      const report = pdfReportData({ planning, estimate, project: details, subject, bid, decision })
      const blob = await pdf(createElement(EstimateDocument, { report, logo: vedLogo })).toBlob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url; link.download = Array.from(`VED-${subject}-${details.name}${estimate?.version_number ? `-v${estimate.version_number}` : ''}.pdf`, character => character.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(character) ? '-' : character).join('')
      document.body.appendChild(link); link.click(); link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch { setError('The PDF could not be made. Try again.') }
    finally { setBusy(false) }
  }
  return <span className="inline-grid max-w-full gap-1.5 align-middle">
    <Button type="button" variant="outline" disabled={disabled || busy || (!planning && !estimate)} onClick={download}><Icon name="download"/>{busy ? 'Making the PDF…' : label}</Button>
    {error && <span role="alert" className="max-w-[30ch] text-[15px] text-destructive">{error}</span>}
  </span>
}
