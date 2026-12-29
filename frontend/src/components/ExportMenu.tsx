import type { Editor } from '@tiptap/react'
import { downloadMarkdown } from '../lib/exportMarkdown'
import { secondaryButton } from './buttonStyles'
import { Menu, MenuItem } from './Menu'

export function ExportMenu({ editor, title }: { editor: Editor | null; title: string }) {
  return (
    <Menu label="Export document" trigger="Export" triggerClassName={secondaryButton}>
      {(close) => (
        <>
          <MenuItem
            hint="Opens your browser's print window"
            onSelect={() => {
              close()
              // Let the menu close before the print window freezes the page.
              window.setTimeout(() => window.print())
            }}
          >
            PDF or print
          </MenuItem>
          <MenuItem
            hint="Downloads a .md file"
            onSelect={() => {
              close()
              if (editor) downloadMarkdown(title, editor.getJSON())
            }}
          >
            Markdown
          </MenuItem>
        </>
      )}
    </Menu>
  )
}
