import { useEditorState, type Editor } from '@tiptap/react'
import { useRef, type ChangeEvent } from 'react'
import type { DocumentFonts } from '../hooks/useDocumentFonts'
import { BULLET_STYLES, NUMBER_STYLES } from '../lib/listStyle'
import { separateSelectedLines } from '../lib/lines'
import { Menu, MenuItem } from './Menu'

const FONTS = [
  { label: 'Arial', family: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia', family: 'Georgia, serif' },
  { label: 'Times New Roman', family: '"Times New Roman", Times, serif' },
  { label: 'Verdana', family: 'Verdana, sans-serif' },
  { label: 'Trebuchet', family: '"Trebuchet MS", sans-serif' },
  { label: 'Courier New', family: '"Courier New", Courier, monospace' },
]
const FONT_SIZES = [12, 14, 16, 18, 20, 24, 32, 48]

// Mid tones that stay readable on both the light and the dark page.
const TEXT_COLORS = [
  { label: 'Grey', value: '#6b7d77' },
  { label: 'Red', value: '#dc4444' },
  { label: 'Orange', value: '#c96a12' },
  { label: 'Green', value: '#1f9474' },
  { label: 'Blue', value: '#3f82d6' },
  { label: 'Purple', value: '#9263d8' },
  { label: 'Pink', value: '#cf4a8b' },
]
// See-through, so the text on top keeps its contrast in either theme.
const HIGHLIGHT_COLORS = [
  { label: 'Yellow', value: 'rgba(250, 204, 21, 0.4)' },
  { label: 'Orange', value: 'rgba(251, 146, 60, 0.4)' },
  { label: 'Red', value: 'rgba(248, 113, 113, 0.35)' },
  { label: 'Green', value: 'rgba(74, 222, 128, 0.35)' },
  { label: 'Blue', value: 'rgba(96, 165, 250, 0.35)' },
  { label: 'Purple', value: 'rgba(192, 132, 252, 0.35)' },
  { label: 'Grey', value: 'rgba(148, 163, 158, 0.35)' },
]

const trigger =
  'flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-sage-700 hover:bg-sage-100 cursor-pointer dark:text-sage-300 dark:hover:bg-sage-800'

function firstFamily(family: string): string {
  return family.split(',')[0].replace(/["']/g, '').trim()
}

interface SwatchMenuProps {
  label: string
  colors: { label: string; value: string }[]
  current: string | undefined
  icon: string
  onPick: (value: string | null) => void
}

function SwatchMenu({ label, colors, current, icon, onPick }: SwatchMenuProps) {
  return (
    <Menu
      label={label}
      align="left"
      triggerClassName={trigger}
      trigger={
        <span
          className="border-b-4 px-0.5 font-semibold leading-tight"
          style={{ borderColor: current ?? 'currentColor' }}
        >
          {icon}
        </span>
      }
    >
      {(close) => (
        <div className="px-3 py-1.5">
          <div className="flex gap-1.5">
            {colors.map((color) => (
              <button
                key={color.value}
                type="button"
                role="menuitem"
                aria-label={color.label}
                title={color.label}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onPick(color.value)
                  close()
                }}
                className={`h-7 w-7 rounded-full border cursor-pointer ${
                  current === color.value
                    ? 'border-sage-900 ring-2 ring-brand-500 dark:border-white'
                    : 'border-sage-300 dark:border-sage-600'
                }`}
                style={{ backgroundColor: color.value }}
              />
            ))}
          </div>
          <button
            type="button"
            role="menuitem"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onPick(null)
              close()
            }}
            className="mt-2.5 text-sm text-sage-700 underline cursor-pointer dark:text-sage-200"
          >
            Remove color
          </button>
        </div>
      )}
    </Menu>
  )
}

export function TextStyleControls({ editor, fonts }: { editor: Editor; fonts: DocumentFonts }) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const style = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const attributes = current.getAttributes('textStyle')
      return {
        family: attributes.fontFamily as string | undefined,
        size: attributes.fontSize as string | undefined,
        color: attributes.color as string | undefined,
        highlight: attributes.backgroundColor as string | undefined,
      }
    },
  })

  async function handleFontFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const font = await fonts.upload(file)
    if (font) editor.chain().focus().setFontFamily(`"${font.name}"`).run()
  }

  const allFonts = [
    ...FONTS,
    ...fonts.uploaded.map((font) => ({ label: font.name, family: `"${font.name}"` })),
  ]

  return (
    <div className="flex flex-wrap items-center gap-0.5">
      <Menu
        label="Font"
        align="left"
        triggerClassName={`${trigger} w-32 justify-between`}
        trigger={
          <>
            <span className="truncate">{style.family ? firstFamily(style.family) : 'Default'}</span>
            <span aria-hidden="true">▾</span>
          </>
        }
      >
        {(close) => (
          <>
            <MenuItem
              onSelect={() => {
                editor.chain().focus().unsetFontFamily().run()
                close()
              }}
            >
              Default
            </MenuItem>
            {allFonts.map((font) => (
              <MenuItem
                key={font.family}
                onSelect={() => {
                  editor.chain().focus().setFontFamily(font.family).run()
                  close()
                }}
              >
                <span style={{ fontFamily: font.family }}>{font.label}</span>
              </MenuItem>
            ))}
            <div className="my-1 border-t border-sage-200 dark:border-sage-800" />
            <MenuItem
              hint=".ttf, .otf, .woff or .woff2, 2 MB"
              onSelect={() => {
                close()
                fileInputRef.current?.click()
              }}
            >
              Upload a font…
            </MenuItem>
          </>
        )}
      </Menu>
      <input
        ref={fileInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        aria-label="Upload a font file"
        onChange={(event) => void handleFontFile(event)}
        className="hidden"
      />

      <Menu
        label="Text size"
        align="left"
        triggerClassName={trigger}
        trigger={
          <>
            {style.size ? Number.parseInt(style.size, 10) : 'Size'}
            <span aria-hidden="true">▾</span>
          </>
        }
      >
        {(close) => (
          <>
            <MenuItem
              onSelect={() => {
                editor.chain().focus().unsetFontSize().run()
                close()
              }}
            >
              Default
            </MenuItem>
            {FONT_SIZES.map((size) => (
              <MenuItem
                key={size}
                onSelect={() => {
                  editor.chain().focus().setFontSize(`${size}px`).run()
                  close()
                }}
              >
                {size}
              </MenuItem>
            ))}
          </>
        )}
      </Menu>

      <SwatchMenu
        label="Text color"
        icon="A"
        colors={TEXT_COLORS}
        current={style.color}
        onPick={(value) => {
          const chain = editor.chain().focus()
          if (value) chain.setColor(value).run()
          else chain.unsetColor().run()
        }}
      />
      <SwatchMenu
        label="Highlight color"
        icon="H"
        colors={HIGHLIGHT_COLORS}
        current={style.highlight}
        onPick={(value) => {
          const chain = editor.chain().focus()
          if (value) chain.setBackgroundColor(value).run()
          else chain.unsetBackgroundColor().run()
        }}
      />

      {fonts.error && (
        <span role="alert" className="flex items-center gap-2 px-2 text-xs text-red-600 dark:text-red-400">
          {fonts.error}
          <button type="button" onClick={fonts.clearError} className="underline cursor-pointer">
            Dismiss
          </button>
        </span>
      )}
    </div>
  )
}

export function ListStyleMenu({ editor }: { editor: Editor }) {
  const activeList = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current.isActive('orderedList')
        ? ('orderedList' as const)
        : current.isActive('bulletList')
          ? ('bulletList' as const)
          : null,
  })

  function apply(list: 'bulletList' | 'orderedList', listStyle: string | null) {
    const chain = editor.chain().focus()
    if (activeList !== list) {
      chain.command(separateSelectedLines)
      if (list === 'bulletList') chain.toggleBulletList()
      else chain.toggleOrderedList()
    }
    chain.updateAttributes(list, { listStyle }).run()
  }

  return (
    <Menu label="List style" align="left" triggerClassName={trigger} trigger="▾">
      {(close) => (
        <>
          {BULLET_STYLES.map((style) => (
            <MenuItem
              key={style.label}
              onSelect={() => {
                apply('bulletList', style.value)
                close()
              }}
            >
              {style.label}
            </MenuItem>
          ))}
          <div className="my-1 border-t border-sage-200 dark:border-sage-800" />
          {NUMBER_STYLES.map((style) => (
            <MenuItem
              key={style.label}
              onSelect={() => {
                apply('orderedList', style.value)
                close()
              }}
            >
              {style.label}
            </MenuItem>
          ))}
        </>
      )}
    </Menu>
  )
}
