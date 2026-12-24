import { useState } from 'react'
import { FileDown } from 'lucide-react'
import { Button } from '../../components/ui/button.jsx'
import { fetchProject } from '../../api/projects.js'
import vedLogo from '../../assets/ved-logo.png'
import { pdfReportData } from './pdfReportData.js'
import './pdfExport.css'

export function PDFExportButton({ projectId, project, planning, estimate, bid = null, decision, subject = 'Bill of materials', label = 'Export BOM PDF', disabled = false }) {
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
    } catch { setError('PDF export could not be completed. Please try again.') }
    finally { setBusy(false) }
  }
  return <span className="pdf-export-control"><Button type="button" variant="outline" disabled={disabled || busy || (!planning && !estimate)} onClick={download}><FileDown size={16} aria-hidden="true"/>{busy ? 'Creating PDF…' : label}</Button>{error && <small role="alert">{error}</small>}</span>
}
