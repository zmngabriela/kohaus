import SchedulePeriodFilter from './SchedulePeriodFilter'
import { matchesSchedulePeriod, scheduleDate } from '../lib/schedulePeriod'
import TaskCalendar, { taskCalendarLink } from './TaskCalendar'
import EditorDialog from './EditorDialog'
import CrmRecord from './CrmRecord'
import { useEffect, useState } from 'react'
import { deleteTask, fetchTasks, filterTasks, localDate, saveTask } from '../lib/tasks'
import './Tasks.css'

const texts = {
  pt: { title: 'Tarefas', intro: 'Organize os próximos passos e acompanhe seus prazos.', new: 'Nova tarefa', edit: 'Editar tarefa', name: 'Título', due: 'Prazo', priority: 'Prioridade', low: 'Baixa', medium: 'Média', high: 'Alta', client: 'Cliente', lead: 'Lead', property: 'Imóvel', none: 'Sem vínculo', save: 'Salvar tarefa', saving: 'Salvando…', delete: 'Excluir tarefa', confirmDelete: 'Excluir esta tarefa definitivamente? Esta ação não pode ser desfeita.', cancel: 'Cancelar', pending: 'Pendentes', today: 'Hoje', overdue: 'Atrasadas', completed: 'Concluídas', all: 'Todas', empty: 'Nenhuma tarefa nesta lista.', complete: 'Concluir', reopen: 'Reabrir', loading: 'Carregando tarefas…', error: 'Não foi possível acessar ou salvar as tarefas. Tente novamente. Se o problema persistir, verifique a configuração da tabela de tarefas.', retry: 'Tentar novamente' },
  es: { title: 'Tareas', intro: 'Organiza los próximos pasos y controla tus plazos.', new: 'Nueva tarea', edit: 'Editar tarea', name: 'Título', due: 'Fecha límite', priority: 'Prioridad', low: 'Baja', medium: 'Media', high: 'Alta', client: 'Cliente', lead: 'Lead', property: 'Inmueble', none: 'Sin vínculo', save: 'Guardar tarea', saving: 'Guardando…', delete: 'Eliminar tarea', confirmDelete: '¿Eliminar esta tarea definitivamente? Esta acción no se puede deshacer.', cancel: 'Cancelar', pending: 'Pendientes', today: 'Hoy', overdue: 'Atrasadas', completed: 'Completadas', all: 'Todas', empty: 'No hay tareas en esta lista.', complete: 'Completar', reopen: 'Reabrir', loading: 'Cargando tareas…', error: 'No se pudieron cargar o guardar las tareas. Inténtalo de nuevo. Si el problema persiste, revisa la configuración de la tabla de tareas.', retry: 'Reintentar' },
  en: { title: 'Tasks', intro: 'Organize next steps and keep track of deadlines.', new: 'New task', edit: 'Edit task', name: 'Title', due: 'Due date', priority: 'Priority', low: 'Low', medium: 'Medium', high: 'High', client: 'Client', lead: 'Lead', property: 'Property', none: 'Unlinked', save: 'Save task', saving: 'Saving…', delete: 'Delete task', confirmDelete: 'Permanently delete this task? This action cannot be undone.', cancel: 'Cancel', pending: 'Pending', today: 'Today', overdue: 'Overdue', completed: 'Completed', all: 'All', empty: 'No tasks in this list.', complete: 'Complete', reopen: 'Reopen', loading: 'Loading tasks…', error: 'Could not load or save tasks. Try again. If the problem persists, check the tasks table configuration.', retry: 'Retry' },
}
const blank = () => ({ title: '', due_date: localDate(), priority: 'medium', status: 'pending', client_id: null, lead_id: null, property_id: null })
const searchKey = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const person = item => [item.name, item.surname].filter(Boolean).join(' ')
const scheduleLabels = {
  pt: { title: 'Visitas e tarefas', visit: 'Nova visita', taskHistory: 'Histórico de tarefas', visitHistory: 'Histórico de visitas', back: 'Voltar para a agenda' },
  es: { title: 'Visitas y tareas', visit: 'Nueva visita', taskHistory: 'Historial de tareas', visitHistory: 'Historial de visitas', back: 'Volver a la agenda' },
  en: { title: 'Visits and tasks', visit: 'New visit', taskHistory: 'Task history', visitHistory: 'Visit history', back: 'Back to calendar' },
}

export default function Tasks({ language, clients, leads, properties, onSaving, onSaved, initialDraft, followup, visits, onVisit, onNewVisit, visitList, view = 'task-history', onNavigate }) {
  const c = texts[language] || texts.es
  const labels = scheduleLabels[language] || scheduleLabels.es
  const isCalendar = view === 'tasks'
  const isVisitHistory = view === 'visit-history'
  const title = isCalendar ? labels.title : isVisitHistory ? labels.visitHistory : labels.taskHistory
  const [tasks, setTasks] = useState([])
  const [form, setForm] = useState(()=>({...blank(),...initialDraft, ...(followup ? {newFollowup:true} : {})}))
  const [editorOpen, setEditorOpen] = useState(Boolean(initialDraft))
  const [period, setPeriod] = useState({ start:'', end:'' })
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('pending')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    fetchTasks().then(data => { if (active) setTasks(data) }).catch(() => { if (active) setError(true) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [retry])
  async function persist(task, reset = false) {
    onSaving?.()
    setBusy(true)
    setError(false)
    try {
      const saved = await saveTask(task)
      setTasks(current => [...current.filter(t => t.id !== saved.id), saved])
      onSaved?.()
      if (reset) { setForm(blank()); setEditorOpen(false) }
    } catch { setError(true) } finally { setBusy(false) }
  }
  async function remove(task) {
    if (busy || !window.confirm(c.confirmDelete)) return
    onSaving?.()
    setBusy(true)
    setError(false)
    try {
      await deleteTask(task.id)
      setTasks(current => current.filter(item => item.id !== task.id))
      if (form.id === task.id) { setForm(blank()); setEditorOpen(false) }
      onSaved?.('deleted')
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const links = [['client_id', 'client', clients, person], ['lead_id', 'lead', leads, person], ['property_id', 'property', properties, p => `${p.reference || ''} ${p.title}`.trim()]]
  const searchWords = searchKey(search).trim().split(/\s+/).filter(Boolean)
  const start = scheduleDate(period.start)
  const end = scheduleDate(period.end)
  const tasksInPeriod = tasks.filter(task => matchesSchedulePeriod(task.due_date, start, end))
  const matchingTasks = searchWords.length ? tasksInPeriod.filter(task => {
    const linkedValues = links.flatMap(([key, , items, name]) => {
      const item = items.find(record => record.id === task[key])
      return item ? [name(item), item.email, item.phone] : []
    })
    const searchable = searchKey([task.title, ...linkedValues].join(' '))
    return searchWords.every(word => searchable.includes(word))
  }) : tasksInPeriod
  const visibleTasks = filterTasks(matchingTasks, filter)
  const filterLabels = {
    pt: { search: 'Buscar tarefa', status: 'Status da tarefa' },
    es: { search: 'Buscar tarea', status: 'Estado de la tarea' },
    en: { search: 'Search tasks', status: 'Task status' },
  }[language] || { search: 'Buscar tarea', status: 'Estado de la tarea' }
  function newTask() {
    setForm(blank())
    setEditorOpen(true)
  }

  return <section className="dashboard-section tasks-section">
    <header className="crm-section-heading crm-list-heading">
      <h2>{title}</h2>
      {!isCalendar && <div className="schedule-page-actions">
        {onNavigate && <button type="button" className="outline-button" onClick={() => onNavigate('tasks')}>{labels.back}</button>}
        <button type="button" className="crm-create-button" onClick={isVisitHistory ? onNewVisit : newTask}>{isVisitHistory ? labels.visit : c.new}</button>
      </div>}
    </header>
    {error && <div role="alert" className="tasks-error">{c.error} <button type="button" onClick={() => { setLoading(true); setError(false); setRetry(n => n + 1) }} disabled={busy}>{c.retry}</button></div>}
    {editorOpen && <EditorDialog className="schedule-editor" title={form.id ? c.edit : c.new} closeLabel={c.cancel} busy={busy} onClose={() => { setForm(blank()); setEditorOpen(false) }}>
    {error && <p role="alert">{c.error}</p>}
    <form className="tasks-form" onSubmit={e => { e.preventDefault(); const {newFollowup,...values}=form; if (form.title.trim()) persist({ ...values, status: e.nativeEvent.submitter?.value === 'complete' ? 'completed' : form.status, id: form.id || `${newFollowup ? 'followup' : 'task'}-${crypto.randomUUID()}` }, true) }}>
      <fieldset disabled={loading || busy}>
        <label className="tasks-wide">{c.name}<input required maxLength={200} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
        <label>{c.due}<input type="date" required value={form.due_date} onChange={e => setForm({ ...form, due_date: e.target.value })} /></label>
        <label>{c.priority}<select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })}>{['low', 'medium', 'high'].map(v => <option key={v} value={v}>{c[v]}</option>)}</select></label>
        {links.map(([key, label, items, name]) => <label key={key}>{c[label]}<select value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value || null })}><option value="">{c.none}</option>{items.map(item => <option key={item.id} value={item.id}>{name(item)}</option>)}</select></label>)}
        <div className="tasks-actions tasks-wide">{form.title.trim() && form.due_date && <a className="task-calendar-link" href={taskCalendarLink(form)} target="_blank" rel="noreferrer">{{pt:'Adicionar ao Google Agenda',es:'Añadir a Google Calendar',en:'Add to Google Calendar'}[language]}</a>}{form.id && <button type="button" disabled={busy} onClick={() => remove(form)}>{c.delete}</button>}<button type="submit" className="crm-create-button">{busy ? c.saving : c.save}</button>{form.id && form.status !== 'completed' && <button type="submit" className="crm-create-button" name="action" value="complete">{busy ? c.saving : c.complete}</button>}<button type="button" onClick={() => { setForm(blank()); setEditorOpen(false) }}>{c.cancel}</button></div>
      </fieldset>
    </form></EditorDialog>}
    {isCalendar ? <>
      <TaskCalendar standalone tasks={tasks} visits={visits} onVisit={onVisit} language={language} disabled={busy} onEdit={task => { setForm(task); setEditorOpen(true) }} />
      <div className="schedule-page-actions">
        <button type="button" className="crm-create-button" onClick={newTask}>{c.new}</button>
        {onNewVisit && <button type="button" className="crm-create-button" onClick={onNewVisit}>{labels.visit}</button>}
        {onNavigate && <>
          <button type="button" className="outline-button" onClick={() => onNavigate('task-history')}>{labels.taskHistory}</button>
          <button type="button" className="outline-button" onClick={() => onNavigate('visit-history')}>{labels.visitHistory}</button>
        </>}
      </div>
    </> : <div className="schedule-history">
      {isVisitHistory ? visitList : <>
        <div className="dashboard-property-filters schedule-filters">
          <label>
            <span>{filterLabels.search}</span>
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <label>
            <span>{filterLabels.status}</span>
            <select value={filter} onChange={event => setFilter(event.target.value)}>
              {['pending', 'today', 'overdue', 'completed', 'all'].map(value => (
                <option key={value} value={value}>{c[value]} ({filterTasks(matchingTasks, value).length})</option>
              ))}
            </select>
          </label>
          <SchedulePeriodFilter language={language} start={period.start} end={period.end}
            onChange={(boundary, value) => setPeriod(current => ({ ...current, [boundary]: value }))} />
        </div>
        {loading ? <p role="status">{c.loading}</p> : <div className="tasks-list">{visibleTasks.map(task => <CrmRecord collapseActions key={task.id} language={language} title={task.title}
          meta={<span className="task-emphasis"><strong className={task.status === 'pending' && task.due_date < localDate() ? 'task-deadline is-overdue' : 'task-deadline'}>{c.due}: {new Intl.DateTimeFormat(language).format(new Date(`${task.due_date}T12:00:00`))}</strong><span className={`task-priority priority-${task.priority}`}>{c.priority}: {c[task.priority]}</span></span>}
          status={task.status === 'pending' && task.due_date < localDate() ? c.overdue : c[task.status]}
          fields={links.map(([key, label, items, name]) => ({ label: c[label], value: items.find(item => item.id === task[key]) ? name(items.find(item => item.id === task[key])) : c.none }))}
          editLabel={c.edit} disabled={busy} onEdit={() => { setForm(task); setEditorOpen(true) }}
          actions={<><a href={taskCalendarLink(task)} target="_blank" rel="noreferrer">{{pt:"Adicionar ao Google Agenda",es:"Añadir a Google Calendar",en:"Add to Google Calendar"}[language]}</a><button disabled={busy} type="button" className="dashboard-property-edit" onClick={() => persist({ ...task, status: task.status === 'pending' ? 'completed' : 'pending' })}>{busy ? c.saving : task.status === 'pending' ? c.complete : c.reopen}</button></>}>
    </CrmRecord>)}{!error && !visibleTasks.length && <p>{c.empty}</p>}</div>}
      </>}
    </div>}
  </section>
}
