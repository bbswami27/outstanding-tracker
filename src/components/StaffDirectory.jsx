import React,{useMemo,useState} from 'react';
import * as XLSX from 'xlsx';
import staff from '../data/staffDirectory.json';
export default function StaffDirectory({onBack}){
 const [q,setQ]=useState(''),[area,setArea]=useState('All'),[designation,setDesignation]=useState('All');
 const areas=useMemo(()=>['All',...new Set(staff.map(x=>x.businessArea))],[ ]);
 const designations=useMemo(()=>['All',...new Set(staff.map(x=>x.designation))],[ ]);
 const rows=staff.filter(x=>(area==='All'||x.businessArea===area)&&(designation==='All'||x.designation===designation)&&[x.name,x.city,x.email,x.designation,x.businessArea].join(' ').toLowerCase().includes(q.toLowerCase()));
 const exportXlsx=()=>{const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.json_to_sheet(rows),'Staff Directory');XLSX.writeFile(w,'Haryana_Staff_Directory.xlsx')};
 return <section className="panel" style={{padding:12}}><div className="panel-header"><div><button className="btn-export" onClick={onBack}>← Back to Dashboard</button><h2>Haryana Staff Directory</h2><p>{rows.length} of {staff.length} records · Source: supplied staff roster</p></div><button className="btn-export" onClick={exportXlsx}>Export Excel</button></div><div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'12px 0'}}><input aria-label="Search staff" placeholder="Search name, city, email..." value={q} onChange={e=>setQ(e.target.value)}/><select value={area} onChange={e=>setArea(e.target.value)}>{areas.map(x=><option key={x}>{x}</option>)}</select><select value={designation} onChange={e=>setDesignation(e.target.value)}>{designations.map(x=><option key={x}>{x}</option>)}</select></div><div style={{overflowX:'auto'}}><table><thead><tr>{['B.AREA','City','Designation','Name','Mail ID'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((x,i)=><tr key={i}><td>{x.businessArea}</td><td>{x.city}</td><td>{x.designation}</td><td>{x.name}</td><td><a href={'mailto:'+x.email}>{x.email}</a></td></tr>)}</tbody></table></div><p style={{fontSize:12,color:'#64748b'}}>Email addresses are imported as supplied. Verify ambiguous or potentially mismatched entries before using them for official communication.</p></section>;
}
