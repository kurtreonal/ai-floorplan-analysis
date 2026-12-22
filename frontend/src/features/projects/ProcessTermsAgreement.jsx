// T2.2 (panel items S7, S12): the Client's agreement to the text an Admin wrote in Settings.
// The backend checks the version again when the request is sent.
export function ProcessTermsAgreement({ terms, agreed, onChange, disabled = false }) {
  return <label className="process-terms-agree"><input type="checkbox" checked={agreed} disabled={disabled} onChange={event => onChange(event.target.checked)}/>
    I have read and agree to this process and terms (version {terms.version}).</label>
}
