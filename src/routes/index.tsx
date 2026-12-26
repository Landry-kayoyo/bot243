import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Download, Search, ArrowUpRight, Star, ShieldCheck, Network, Globe, SlidersHorizontal, ChevronDown } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { csvFor } from '@/lib/catalogue';
import { resultsQuery, parseGithubLink, isLink, detailQuery, fileSize, metadata } from '@/lib/github';
import { Button, Badge, FilterChip, SearchBar, Filters, ProjectCard, ErrorState, EmptyState, Skeleton } from '@/components/catalogue-ui';
import { useApp } from '@/components/catalogue-state';
export const Route = createFileRoute('/')({
 validateSearch: (s: Record<string, unknown>): { q?: string; language?: string; page?: number; sort?: string; view?: string } => ({ ...(typeof s['q'] === 'string' && s['q'] ? {q:s['q']} : {}), ...(typeof s['language'] === 'string' && s['language'] ? {language:s['language']} : {}), ...(Number(s['page']) > 1 ? {page:Math.min(84,Math.floor(Number(s['page'])))} : {}), ...(s['sort'] === 'updated' || s['sort'] === 'relevance' ? {sort:s['sort']} : {}), ...(s['view'] === 'favorites' ? {view:'favorites'} : {}) }),
 loaderDeps: ({search}) => ({q:search.q??'',language:search.language??'',page:search.page??1,sort:search.sort??'stars',skip:search.view === 'favorites'}),
 loader: ({context,deps}) => context.queryClient.ensureQueryData(resultsQuery(deps.q,deps.language,deps.page,deps.sort,isLink(deps.q)||deps.skip)),
 head: () => metadata('Recherche','Recherchez des projets open source de cybersécurité sur GitHub, enregistrez vos favoris et téléchargez le code.'),
 pendingComponent: Skeleton, errorComponent: ({error}) => <ErrorState error={error}/>, notFoundComponent: () => <EmptyState>Revenez à la recherche.</EmptyState>, component: Catalogue,
});
const subjects = [{name:'osint',icon:Search,q:'osint'},{name:'forensics',icon:ShieldCheck,q:'forensics'},{name:'réseau',icon:Network,q:'network security'},{name:'web',icon:Globe,q:'web security'},{name:'firewall',icon:ShieldCheck,q:'firewall'}];
function Catalogue() {
 const search = Route.useSearch(); const navigate = Route.useNavigate(); const q=search.q??'', language=search.language??'', page=search.page??1, sort=search.sort??'stars';
 const {setLastSearch,setDownload,favorites} = useApp(); const {data,isFetching,refetch} = useSuspenseQuery(resultsQuery(q,language,page,sort,isLink(q)||search.view === 'favorites')); const [input,setInput]=useState(q);
 useEffect(() => setInput(q),[q]); useEffect(() => { setLastSearch('/'+(typeof window !== 'undefined' ? window.location.search : '')); },[q,language,page,sort,setLastSearch]);
 const update = (values: {q?: string|undefined; language?: string|undefined; page?: number|undefined; sort?: string|undefined}) => navigate({to:'/',search:{...search,...values},resetScroll:false});
 const link=parseGithubLink(input); const preview=useQuery({...detailQuery(link?.owner??'',link?.repo??''), enabled:Boolean(link), refetchOnWindowFocus:false});
 const submit = () => { if (input.trim() === q && page === 1) void refetch(); else void update({q:input.trim()||undefined,page:undefined}); };
 const exportCsv=()=>{ const url=URL.createObjectURL(new Blob([csvFor(items)],{type:'text/csv;charset=utf-8;'})); const a=document.createElement('a');a.href=url;a.download='kaliscope-projets.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000); };
 const items = search.view === 'favorites' ? favorites.filter(r=>(!language||r.language===language)&&(!q||r.full_name.toLowerCase().includes(q.toLowerCase()))) : data.items;
 return <><div className="page-title"><div><span className="section-kicker">CATALOGUE OPEN SOURCE</span><h1>Recherche</h1></div><span className="live-label"><i/>GitHub en direct</span></div><section className="search-section" aria-label="Recherche de projets"><SearchBar value={input} onChange={setInput} onSubmit={submit} loading={isFetching}/><div className="quick-filters">{subjects.map(({name,icon:Icon,q:subject})=><FilterChip key={name} active={q===subject} onClick={()=>void update({q:subject,page:undefined})}><Icon size={16}/>{name}</FilterChip>)}</div></section>
 {isLink(input) && !link && <ErrorState error="Lien invalide. Collez un lien https://github.com/proprietaire/depot."/>}
 {link && <section className="link-preview" aria-label="Aperçu du lien GitHub">{preview.isPending ? <p>Chargement du dépôt…</p> : preview.error ? <ErrorState error={preview.error} onRetry={()=>void preview.refetch()}/> : preview.data && <><div className="section-kicker">LIEN GITHUB RECONNU</div><h2>{preview.data.full_name}</h2><div className="card-badges"><Badge><Star size={14}/>{preview.data.stargazers_count}</Badge><Badge>{preview.data.license?.spdx_id??'Sans licence détectée'}</Badge><Badge>{fileSize((preview.data.size??0)*1024)} sur le dépôt</Badge></div><div className="preview-actions"><Button asChild variant="outline"><Link to="/projet/$proprietaire/$depot" params={{proprietaire:link.owner,depot:link.repo}}>Voir détails<ArrowUpRight/></Link></Button><Button onClick={()=>setDownload(preview.data)}><Download/>Télécharger</Button></div></>}</section>}
 <Filters language={language} sort={sort} onLanguage={v=>void update({language:v||undefined,page:undefined})} onSort={v=>void update({sort:v==='stars'?undefined:v,page:undefined})}/>
 <div className="results-title"><h2>{q&&!isLink(q)?`Résultats pour « ${q} »`:'Projets à découvrir'}<span>{new Intl.NumberFormat('fr-FR').format(data.total)}</span></h2><Button variant="ghost" disabled={!items.length} onClick={exportCsv}><Download size={16}/><span>Exporter CSV</span></Button></div>
 {data.error && <ErrorState error={data.error} onRetry={()=>void refetch()}/>}{!data.error&&!items.length&&!isLink(q)&&<EmptyState>Essayez un autre sujet ou choisissez tous les langages.</EmptyState>}
 <div className="project-grid" aria-busy={isFetching}>{items.map(r=><ProjectCard key={r.id} repo={r}/>)}</div>{!isLink(q)&&items.length>0&&page*12<Math.min(data.total,1000)&&<div className="load-more"><Button variant="outline" loading={isFetching} onClick={()=>void update({page:page+1})}>Charger plus<ChevronDown/></Button><small>{items.length} projets affichés</small></div>}
 </>;
}
