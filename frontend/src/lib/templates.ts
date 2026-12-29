export interface DocumentTemplate {
  name: string
  description: string
  title?: string
  contentHtml?: string
}

export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  { name: 'Blank document', description: 'Start from an empty page' },
  {
    name: 'Meeting notes',
    description: 'Agenda, decisions, actions',
    title: 'Meeting notes',
    contentHtml:
      '<h1>Meeting notes</h1><p><strong>Date:</strong> </p><p><strong>Attendees:</strong> </p>' +
      '<h2>Agenda</h2><ol><li><p></p></li></ol>' +
      '<h2>Decisions</h2><ul><li><p></p></li></ul>' +
      '<h2>Action items</h2><ul><li><p></p></li></ul>',
  },
  {
    name: 'Project brief',
    description: 'Goal, scope, timeline, risks',
    title: 'Project brief',
    contentHtml:
      '<h1>Project brief</h1><h2>Goal</h2><p>What should be true when this is done?</p>' +
      '<h2>In scope</h2><ul><li><p></p></li></ul><h2>Out of scope</h2><ul><li><p></p></li></ul>' +
      '<h2>Timeline</h2><p></p><h2>Risks</h2><ul><li><p></p></li></ul>',
  },
]
