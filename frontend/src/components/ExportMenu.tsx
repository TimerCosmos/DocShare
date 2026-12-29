import { secondaryButton } from './buttonStyles'
import { Menu, MenuItem } from './Menu'

interface ExportMenuProps {
  fileLabel: string
  fileHint: string
  onDownload: () => void
}

export function ExportMenu({ fileLabel, fileHint, onDownload }: ExportMenuProps) {
  return (
    <Menu label="Export" trigger="Export" triggerClassName={secondaryButton}>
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
            hint={fileHint}
            onSelect={() => {
              close()
              onDownload()
            }}
          >
            {fileLabel}
          </MenuItem>
        </>
      )}
    </Menu>
  )
}
