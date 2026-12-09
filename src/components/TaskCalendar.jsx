import { useState } from 'react'
import { localDate } from '../lib/tasks'
import { formatVisitTime, visitLocalTime } from '../lib/visitTime'

export function taskCalendarLink(task) {
  const start = new Date(`${task.due_date}T12:00:00`)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE', text: task.title,
    dates: `${localDate(start).replaceAll('-', '')}/${localDate(end).replaceAll('-', '')}`,
    details: 'KOHAUS CRM',
  })}`
}

export default function TaskCalendar({ tasks, visits = [], language, onEdit, onVisit, disabled, initialDate, standalone = false, renderHeader }) {
  const [month, setMonth] = useState(() => {
    const date = initialDate ? new Date(initialDate + 'T12:00:00') : new Date()
    return new Date(date.getFullYear(), date.getMonth(), 1)
  })
  const calendarLabel = onVisit && {pt:'Calendário de visitas e tarefas',es:'Calendario de visitas y tareas',en:'Visits and tasks calendar'}[language]
  const c = {
    pt: ['Calendário de tarefas', 'Mês anterior', 'Próximo mês', 'Hoje', 'Alta', 'Média', 'Baixa', 'Concluída'],
    es: ['Calendario de tareas', 'Mes anterior', 'Mes siguiente', 'Hoy', 'Alta', 'Media', 'Baja', 'Completada'],
    en: ['Task calendar', 'Previous month', 'Next month', 'Today', 'High', 'Medium', 'Low', 'Completed'],
  }[language] || []
  const offset = (month.getDay() + 6) % 7
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells = Array.from({length: Math.ceil((offset + count) / 7) * 7}, (_, i) => new Date(month.getFullYear(), month.getMonth(), i - offset + 1))
  const shift = delta => setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1))
  const monthLabel = new Intl.DateTimeFormat(language, {month:'long', year:'numeric'}).format(month)
  const goToCurrentMonth = () => {
    const today = new Date()
    setMonth(new Date(today.getFullYear(), today.getMonth(), 1))
  }
  return <section className={standalone ? "task-calendar is-standalone" : "task-calendar"} aria-label={calendarLabel || c[0]}>
    {renderHeader ? renderHeader({
      title:monthLabel,
      previous:() => shift(-1),
      next:() => shift(1),
      today:goToCurrentMonth,
      previousLabel:c[1],
      nextLabel:c[2],
    }) : <div className="task-calendar-head">
      {!standalone && <h3>{monthLabel}</h3>}
      <div className="task-calendar-navigation">
      {standalone && <span className="task-calendar-month" aria-live="polite">{monthLabel}</span>}
      <button type="button" aria-label={c[1]} onClick={() => shift(-1)}>←</button>
      <button type="button" onClick={goToCurrentMonth}>{c[3]}</button>
      <button type="button" aria-label={c[2]} onClick={() => shift(1)}>→</button>
    </div></div>}
    <div className="task-calendar-scroll"><table aria-label={calendarLabel || c[0]}><thead><tr>{Array.from({length:7}, (_, i) => <th key={i} scope="col">{new Intl.DateTimeFormat(language, {weekday:'short'}).format(new Date(2026, 0, 5 + i))}</th>)}</tr></thead>
      <tbody>{Array.from({length:cells.length / 7}, (_, week) => <tr key={week}>{cells.slice(week * 7, week * 7 + 7).map(date => {
        const day = localDate(date)
        return <td key={day} className={date.getMonth() !== month.getMonth() ? 'outside-month' : ''}>
          <div className="task-calendar-day">
            <time className="task-calendar-date" dateTime={day} aria-current={day === localDate() ? 'date' : undefined}>{date.getDate()}</time>
            <div className="task-calendar-events">
              {visits.filter(visit => visitLocalTime(visit.scheduledAt).slice(0,10) === day).map(visit => (
                <button type="button" className="task-calendar-event is-visit" disabled={disabled} key={visit.id} title={visit.contactName} onClick={() => onVisit(visit)}>
                  <time className="task-calendar-event-time" dateTime={visit.scheduledAt}>{formatVisitTime(visit.scheduledAt, language, {hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}</time>{' '}
                  <span className="task-calendar-event-title">{visit.contactName}</span>
                </button>
              ))}
              {tasks.filter(task => task.due_date === day).map(task => {
                const complete = task.status === 'completed'
                const status = complete ? c[7] : c[{high:4,medium:5,low:6}[task.priority]]
                return <button type="button" key={task.id} disabled={disabled}
                  className={`task-calendar-event priority-${task.priority}${complete ? ' is-complete' : ''}`}
                  aria-label={[task.title, status].filter(Boolean).join(' ')}
                  title={task.title} onClick={() => onEdit(task)}>
                  <strong className="task-calendar-event-title">{task.title}</strong>
                </button>
              })}
            </div>
          </div>
        </td>
      })}</tr>)}</tbody>
    </table></div>
  </section>
}
