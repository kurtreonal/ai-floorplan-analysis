import {LayoutTypeChoices} from './LayoutTypeChoices.jsx'
import {useEffect,useRef,useState} from 'react'
import {workflowRequest} from '../../api/clientWorkflow.js'
import {Button} from '../../components/ui/button.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import {ProjectIntakeFields} from './ProjectIntakeFields.jsx'
import {allowedLayoutsForScopes,intakePayload,intakeValues} from './projectIntake.js'
import {FLOOR_PLAN_ACCEPT} from './FloorPlanUploadForm.jsx'
import {UploadRulesNotice} from './UploadRulesNotice.jsx'
import {ProcessTermsStep} from './ProcessTermsStep.jsx'

// T2.4 "All": separate lighting, power and data files for one floor, saved together or not at all.
const ALL_LAYOUTS=[['lighting','Lighting'],['power','Power'],['data','Data']]
const newRow=()=>({id:crypto.randomUUID(),floor:'',file:null,files:{},all:false,uploaded:false,layoutTypes:[]})

export function ClientPlanSubmission({project,onSubmitted,onClose,embedded=false,onBusyChange}) {
  const [values,setValues]=useState(()=>intakeValues())
  const [designers,setDesigners]=useState([]),[floors,setFloors]=useState([])
  const [rows,setRows]=useState([newRow()])
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [createdId,setCreatedId]=useState(project?.id || null)
  const [rules,setRules]=useState(null),[rulesFailed,setRulesFailed]=useState(false)
  // T2.2: a new request starts with the process and terms. Adding files to a request that was
  // already sent needs no new agreement. agreedTo: undefined until the Client continues.
  const [terms,setTerms]=useState(null),[agreedTo,setAgreedTo]=useState(project?null:undefined),[termsFailed,setTermsFailed]=useState(false)
  const onTermsStep=agreedTo===undefined
  const submission=useRef({id:project?.id,requestId:crypto.randomUUID()})
  const needsFiles=Boolean(project) || values.blueprintAvailability==='available_now'
  const allowed=project?.allowed_layout_types || allowedLayoutsForScopes(values.serviceScopes)
  const canAll=ALL_LAYOUTS.every(([id])=>allowed.includes(id))
  const isAll=row=>canAll && row.all
  useEffect(()=>{const c=new AbortController();Promise.all([workflowRequest('/client/designers',{signal:c.signal}),project?workflowRequest(`/client/projects/${project.id}/files`,{signal:c.signal}):Promise.resolve([])])
    .then(([d,f])=>{setDesigners(d);setFloors(f)}).catch(e=>{if(e.name!=='AbortError')setError(e.message)});return()=>c.abort()},[project])
  // A failed rules request only affects the notice; it never blocks sending files.
  useEffect(()=>{const c=new AbortController();workflowRequest('/client/upload-rules',{signal:c.signal}).then(setRules).catch(e=>{if(e.name!=='AbortError')setRulesFailed(true)});return()=>c.abort()},[])
  useEffect(()=>{if(!onTermsStep || termsFailed)return;const c=new AbortController();workflowRequest('/client/process-terms',{signal:c.signal}).then(data=>{setTerms(data)}).catch(e=>{if(e.name!=='AbortError'){setError(e.message);setTermsFailed(true)}});return()=>c.abort()},[onTermsStep,termsFailed])
  function rowChange(id,changes){setRows(current=>current.map(row=>row.id===id?{...row,...changes}:row))}
  async function submit(event) {
    event.preventDefault();if(busy)return
    if(needsFiles && rows.some(row=>!row.uploaded && isAll(row) && ALL_LAYOUTS.some(([id])=>!row.files[id]))){setError('"All layouts" needs a lighting, a power and a data file.');return}
    if(needsFiles && rows.some(row=>!row.uploaded && !isAll(row) && !row.file)){setError('Choose a file for each floor-plan row.');return}
    if(needsFiles && rows.some(row=>!row.uploaded && !isAll(row) && !row.layoutTypes?.length)){setError('Select the layout types included in each file.');return}
    setBusy(true);setError('');setNotice('')
    onBusyChange?.(true)
    try {
      if(!submission.current.id){
        const data=new FormData(event.currentTarget)
        const result=await workflowRequest('/client/projects',{method:'POST',body:{...intakePayload(values),terms_version:agreedTo,request_id:submission.current.requestId,preferred_designer_id:data.get('designer')?Number(data.get('designer')):null}})
        submission.current.id=result.id
        setCreatedId(result.id)
      }
      for(const row of (needsFiles ? rows.filter(row=>!row.uploaded) : [])){
        const body=new FormData();body.append('request_id',row.id);if(row.floor)body.append('floor_id',row.floor)
        if(isAll(row)){
          for(const [id] of ALL_LAYOUTS)body.append(`${id}_file`,row.files[id])
          await workflowRequest(`/client/projects/${submission.current.id}/floor-plans/all`,{method:'POST',body})
        }else{
          body.append('file',row.file);for(const type of row.layoutTypes)body.append('layout_types',type)
          await workflowRequest(`/client/projects/${submission.current.id}/floor-plans`,{method:'POST',body})
        }
        rowChange(row.id,{uploaded:true})
      }
      const message=needsFiles ? 'Floor plans sent to Admin. Your preferred designer will be considered during assignment.' : 'Project request sent to Admin. No floor-plan file is required. Admin will confirm the instructions and assigned Designer.'
      setNotice(message);onSubmitted?.(message)
    } catch(e){
      // VED changed the text meanwhile: read it again. The form keeps everything typed so far.
      if(e.code==='TERMS_NOT_AGREED'){setTerms(null);setAgreedTo(undefined)}
      setError(`${e.message}${submission.current.id?' Your request and completed uploads are kept. Retry only the remaining files.':''}`)}finally{setBusy(false);onBusyChange?.(false)}
  }
  return <section className={`workflow-panel client-plan-submission${embedded?' is-embedded':''}`} aria-label={embedded?'Project request form':undefined} aria-labelledby={embedded?undefined:'client-submission-title'}>{!embedded&&<header className="account-section-heading"><div><h2 id="client-submission-title">{project?`Send plans · ${project.name}`:'Project details'}</h2><p>Admin reviews your request and assigns a designer.</p></div><Button variant="ghost" onClick={onClose} disabled={busy}>Back to projects</Button></header>}
    {!project && <p className="client-request-step">{onTermsStep?'Step 1 of 2: Process and terms':'Step 2 of 2: Project details and floor plans'}</p>}
    {onTermsStep && error && <p role="alert">{error}</p>}
    {onTermsStep && !terms && (termsFailed?<Button type="button" variant="outline" onClick={()=>{setError('');setTermsFailed(false)}}>Load the process and terms</Button>:<Loading label="Loading the process and terms…" plain/>)}
    {onTermsStep && terms && <ProcessTermsStep key={terms.version} terms={terms} rules={rules} rulesFailed={rulesFailed} onClose={embedded?onClose:undefined} onContinue={version=>{setError('');setAgreedTo(version)}}/>}
    <form onSubmit={submit} hidden={onTermsStep}>
      {!project && <div className="project-form"><ProjectIntakeFields values={values} hideClient disabled={busy || Boolean(createdId)} onChange={event=>setValues(current=>({...current,[event.target.name]:event.target.value}))}/>
        <label>Preferred designer<select name="designer" disabled={busy || Boolean(createdId)}><option value="">Let Admin recommend a designer</option>{designers.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select><small>Preference only; Admin confirms the assignment.</small></label></div>}
      {needsFiles && <UploadRulesNotice allowed={allowed} scopes={project?[]:values.serviceScopes} rules={rules} failed={rulesFailed}/>}
      <div className="studio-table-scroll" hidden={!needsFiles}><table className="studio-project-table"><caption>Floor-plan files</caption><thead><tr><th>Floor</th><th>Plan name</th><th>Layout types</th><th>File</th><th>Action</th></tr></thead><tbody>{rows.map((row,i)=><tr key={row.id}><td><select aria-label={`Floor for file ${i+1}`} value={row.floor} disabled={busy || row.uploaded} onChange={e=>rowChange(row.id,{floor:e.target.value})}><option value="">Add new floor</option>{floors.map(f=><option value={f.id} key={f.id}>{f.name}</option>)}</select></td><td><span className="project-status">Pending designer name</span></td><td>{canAll && <label className="layout-all-choice"><input type="checkbox" checked={row.all} disabled={busy || row.uploaded} onChange={e=>rowChange(row.id,{all:e.target.checked})}/>All layouts: separate lighting, power and data files</label>}{!isAll(row) && <LayoutTypeChoices value={row.layoutTypes} onChange={layoutTypes=>rowChange(row.id,{layoutTypes})} disabled={busy || row.uploaded} allowed={allowed}/>}</td><td>{row.uploaded?<span>Sent · {isAll(row)?'3 files':row.file.name}</span>:isAll(row)?ALL_LAYOUTS.map(([id,label])=><label key={id} className="layout-all-file">{label}<input aria-label={`${label} file ${i+1}`} type="file" required={needsFiles} accept={FLOOR_PLAN_ACCEPT} disabled={busy} onChange={e=>rowChange(row.id,{files:{...row.files,[id]:e.target.files[0] || null}})}/></label>):<input aria-label={`Floor-plan file ${i+1}`} type="file" required={needsFiles} accept={FLOOR_PLAN_ACCEPT} disabled={busy} onChange={e=>rowChange(row.id,{file:e.target.files[0] || null})}/>}</td><td><Button type="button" variant="ghost" disabled={busy || row.uploaded || rows.length===1} onClick={()=>setRows(current=>current.filter(r=>r.id!==row.id))}>Remove</Button></td></tr>)}</tbody></table></div>
      <p hidden={needsFiles}>You can endorse this project without a file. Admin will confirm whether the Designer should create the plan from scratch.</p>
      <div className="account-actions">{embedded&&<Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>}<Button type="button" hidden={!needsFiles} variant="outline" disabled={busy} onClick={()=>setRows(current=>[...current,newRow()])}>Add floor / plan</Button><Button type="submit" disabled={busy || (needsFiles ? rows.every(row=>row.uploaded) : Boolean(createdId))}>{busy?'Sending…':needsFiles?'Send to Admin':'Send project request'}</Button></div>
      {!onTermsStep && error && <p role="alert">{error}</p>}{notice && <p className="account-notice" role="status">{notice}</p>}
    </form>
  </section>
}
