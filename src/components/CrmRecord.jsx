import { Children, Fragment, useId, useRef, useState } from 'react'
import EditorDialog from './EditorDialog'
import './CrmRecord.css'

export default function CrmRecord({ title, meta, fields = [], status, image, imageAlt = title, editLabel, onEdit, language, children, initiallyOpen = false, actions, summaryExtra, disabled = false, className = '', collapseActions = false }) {
  const [editing, setEditing] = useState(initiallyOpen)
  const menuId = useId()
  const optionsMenu = useRef(null)
  const optionsLabel = { pt: 'Mais opções', es: 'Más opciones', en: 'More options' }[language] || 'More options'
  const labels = { pt: ['Gerenciar', 'Fechar'], es: ['Gestionar', 'Cerrar'], en: ['Manage', 'Close'] }[language] || ['Manage', 'Close']
  const editAction = onEdit && <button type="button" className="dashboard-property-edit" disabled={disabled} onClick={onEdit}>{editLabel}</button>
  const manageAction = children && <button type="button" className="dashboard-property-edit" onClick={() => setEditing(true)}>{labels[0]}</button>
  const recordActions = [editAction, actions?.type === Fragment ? actions.props.children : actions, manageAction]

  function positionOptions(event) {
    const trigger = event.currentTarget.getBoundingClientRect()
    const spaceBelow = window.innerHeight - trigger.bottom
    const openAbove = spaceBelow < 180 && trigger.top > spaceBelow
    const menu = optionsMenu.current
    menu.style.setProperty('--options-right', `${Math.max(8, window.innerWidth - trigger.right)}px`)
    menu.style.setProperty('--options-top', openAbove ? 'auto' : `${trigger.bottom + 4}px`)
    menu.style.setProperty('--options-bottom', openAbove ? `${window.innerHeight - trigger.top + 4}px` : 'auto')
    menu.style.setProperty('--options-height', `${Math.max(0, (openAbove ? trigger.top : spaceBelow) - 12)}px`)
  }

  return <article className={`crm-record ${className}`}>
    <div className={`crm-record-summary${collapseActions ? ' has-collapsed-actions' : ''}${image ? ' has-image' : ''}`}>
      {image && <img src={image} alt={imageAlt} loading="lazy" />}
      <div className="crm-record-copy"><h3>{title}</h3><p>{meta}</p>
        <dl className="crm-record-fields">{fields.filter(field => field.value).map((field, index) => <div key={index}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>
        {summaryExtra}
      </div>
      <div className="crm-record-actions"><span>{status}</span>
        {collapseActions ? <>
          <button type="button" className="crm-record-options-toggle" aria-label={`${optionsLabel} · ${title}`}
            popoverTarget={menuId} onClick={positionOptions}><span aria-hidden="true">•••</span></button>
          <div id={menuId} ref={optionsMenu} className="crm-record-options" popover="auto" onClick={event => {
            if (event.target.closest('button:not(:disabled), a[href]')) event.currentTarget.hidePopover?.()
          }}>
            <ul className="crm-record-options-list" role="list">
              {Children.map(recordActions, action => action && <li>{action}</li>)}
            </ul>
          </div>
        </> : <>{editAction}{actions}{manageAction}</>}
      </div>
    </div>
    {editing && <EditorDialog title={title} closeLabel={labels[1]} onClose={() => setEditing(false)}><div className="crm-record-editor">{children}</div></EditorDialog>}
  </article>
}
