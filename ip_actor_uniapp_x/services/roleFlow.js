import definitions from '../pen/roleFlows.json'
export function roleFlow(role,platform='web'){
 const rows=definitions.flows[role]||[]
 const labels=rows.map(([title,caption])=>[title,caption])
 const targets=rows.map(([, ,target,mobile])=>platform==='mobile'&&mobile?mobile:target)
 function stage(code,requested){
  const index=Number(requested)-1
  if(Number.isInteger(index)&&index>=0&&targets[index]===code)return index+1
  return definitions.aliases[role]?.[code]||rows.findIndex(r=>r[2]===code)+1||1
 }
 return {labels,targets,stage}
}
