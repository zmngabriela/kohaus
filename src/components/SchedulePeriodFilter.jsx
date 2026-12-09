import { scheduleDate } from '../lib/schedulePeriod'

const labels = {
  pt: ['Data inicial', 'Data final', 'dd/mm/aaaa'],
  es: ['Fecha inicial', 'Fecha final', 'dd/mm/aaaa'],
  en: ['Start date', 'End date', 'dd/mm/yyyy'],
}

export default function SchedulePeriodFilter({ language, start, end, onChange }) {
  const [startLabel, endLabel, placeholder] = labels[language] || labels.en
  return <>
    {[['start', startLabel, start], ['end', endLabel, end]].map(([key, label, value]) => (
      <label key={key}>
        <span>{label}</span>
        <input type="text" placeholder={placeholder} value={value} maxLength={10}
          aria-invalid={value.length === 10 && !scheduleDate(value) ? true : undefined}
          onChange={event => onChange(key, event.target.value)} />
      </label>
    ))}
  </>
}
