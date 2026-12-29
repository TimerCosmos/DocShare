import type { DocumentKind, SheetData } from '../types/api'

export interface DocumentTemplate {
  kind: DocumentKind
  name: string
  description: string
  title?: string
  contentHtml?: string
  sheetData?: SheetData
}

export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  { kind: 'document', name: 'Blank document', description: 'Start from an empty page' },
  {
    kind: 'document',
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
    kind: 'document',
    name: 'Project brief',
    description: 'Goal, scope, timeline, risks',
    title: 'Project brief',
    contentHtml:
      '<h1>Project brief</h1><h2>Goal</h2><p>What should be true when this is done?</p>' +
      '<h2>In scope</h2><ul><li><p></p></li></ul><h2>Out of scope</h2><ul><li><p></p></li></ul>' +
      '<h2>Timeline</h2><p></p><h2>Risks</h2><ul><li><p></p></li></ul>',
  },
  { kind: 'sheet', name: 'Blank sheet', description: 'Rows, columns and formulas' },
  {
    kind: 'sheet',
    name: 'Budget',
    description: 'Planned, actual, difference',
    title: 'Budget',
    sheetData: {
      rows: 50,
      cells: {
        A1: 'Item',
        B1: 'Planned',
        C1: 'Actual',
        D1: 'Difference',
        A2: 'Rent',
        D2: '=B2-C2',
        A3: 'Food',
        D3: '=B3-C3',
        A4: 'Travel',
        D4: '=B4-C4',
        A5: 'Other',
        D5: '=B5-C5',
        A6: 'Total',
        B6: '=SUM(B2:B5)',
        C6: '=SUM(C2:C5)',
        D6: '=B6-C6',
      },
    },
  },
]
