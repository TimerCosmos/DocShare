import { Extension } from '@tiptap/react'

// The names match LIST_STYLES in backend/app/services/sanitization.py. null is the default marker.
export const BULLET_STYLES = [
  { value: null, label: '• Filled dot' },
  { value: 'circle', label: '◦ Open circle' },
  { value: 'square', label: '▪ Square' },
]
export const NUMBER_STYLES = [
  { value: null, label: '1. 2. 3.' },
  { value: 'lower-alpha', label: 'a. b. c.' },
  { value: 'lower-roman', label: 'i. ii. iii.' },
]

export const ListStyle = Extension.create({
  name: 'listStyle',
  addGlobalAttributes() {
    return [
      {
        types: ['bulletList', 'orderedList'],
        attributes: {
          listStyle: {
            default: null,
            parseHTML: (element) => element.getAttribute('data-list-style'),
            renderHTML: (attributes) =>
              attributes.listStyle ? { 'data-list-style': String(attributes.listStyle) } : {},
          },
        },
      },
    ]
  },
})
