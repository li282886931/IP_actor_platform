"""Validate the generated miniapp payloads against the live Pydantic contracts."""
import json
import subprocess
from pathlib import Path

from app.schemas.product_supplement import ConfigIn, AssessIn, DispatchIn, VerifyIn
from app.services.product_supplement import catalog

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = r"""
import fs from 'node:fs';
import {newForm, buildPayload} from './ip_actor_uniapp_x/services/productSupplement.js';
const catalog = JSON.parse(fs.readFileSync(0, 'utf8'));
const form = newForm(catalog);
Object.assign(form.config, {name:'财务确认口径',source:'财务函',project_category:'个唱',effective_date:'2026-12-15',signer:'财务',rollback_note:'回滚上一签署版本',evidence_ids:'8,8',net_ticket_rate:'0.8504',tax_mode:'simple',finance_confirmed:'true',commission_rate:'0.1'});
form.config.artist_weights = catalog.artist_dimensions.map(key => ({key,selection:'0.1',finance:'0.1'}));
const source = {source:'项目资料',caliber:'项目级记录',statistical_date:'2026-12-15',version:'1',tier:'second',status:'pending',evidence_ids:'8',source_url:'https://example.org/project'};
Object.assign(form.inputs,{as_of:'2026-12-15',show_date:'2027-06-01',total_cost:'300000',gift_cost_in_budget:'false',permit_received:'false',presale_started:'false',headliner:'false',venue_level_verified:'true',local_occupancy_cap:'0.8',nonrefundable_spend:'0',joint_organizer:'false',regional_artist:'false',presale_ratio:'0'});
form.inputs.ticket_source = {...source};form.inputs.cost_source = {...source};form.inputs.gate_source = {...source};
form.inputs.tickets = [{name:'看台',price:'380',seats:'1000',gifts:'20',sales:{conservative:'200',base:'500',optimistic:'800'}}];
form.inputs.risk_scores.forEach(r=>Object.assign(r,{score:'5',source:{...source}}));
form.inputs.checkpoints.forEach(r=>Object.assign(r,{completed:'false',source:{...source}}));
form.inputs.artists = [{artist_id:'1',identity_compliant:'true',source:{...source},metrics:catalog.artist_dimensions.map(key=>({key,score:'5',source:{...source},platform:'授权平台',window:'近30天',sample_size:'100'}))}];
form.inputs.receipts=[{reference:'银行凭证',kind:'cash',amount:'10000',source:{...source}}];
form.inputs.rights=[{name:'舞台权益',level:'A',quantity:'1',delivery_date:'2027-06-01',carrier:'主屏',acceptance:'现场验收',source:{...source}}];
form.inputs.clearances=[{work:'作品',gate:'G1',source:{...source}}];
form.inputs.cases=[{title:'往届',city:'北京',show_date:'2025-01-01',category:'个唱',source:{...source}}];
form.config_id='7';form.assessment_id='10';form.rule_keys='R1,R1';form.evidence_ids='8';form.note='凭证已核验';
const result={};for(const action of ['config','assess','dispatch','verify'])result[action]={...buildPayload(action,form),request_key:'contract-'+action};
process.stdout.write(JSON.stringify(result));
"""


def test_generated_miniapp_forms_match_all_four_backend_contracts():
    run = subprocess.run(['node', '--input-type=module', '-e', SCRIPT], input=json.dumps(catalog()), text=True,
                         cwd=ROOT, capture_output=True, check=True)
    payloads = json.loads(run.stdout)
    config = ConfigIn.model_validate(payloads['config']).model_dump()
    assessment = AssessIn.model_validate(payloads['assess']).model_dump()
    dispatch = DispatchIn.model_validate(payloads['dispatch']).model_dump()
    review = VerifyIn.model_validate(payloads['verify']).model_dump()
    assert config['config']['evidence_ids'] == [8]
    assert len(config['config']['checkpoint_days']) == 6
    assert len(config['config']['artist_weights']) == 10
    assert len(assessment['inputs']['risk_scores']) == 12
    assert len(assessment['inputs']['artists'][0]['metrics']) == 10
    assert assessment['inputs']['nonrefundable_spend'] == 0
    assert assessment['inputs']['permit_received'] is False
    assert dispatch['rule_keys'] == ['R1']
    assert review['assessment_id'] == 10
