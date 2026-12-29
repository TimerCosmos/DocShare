import { useAuth } from '../context/AuthContext'
import { Menu, MenuItem } from './Menu'

export function AccountMenu() {
  const { user, logout } = useAuth()
  if (!user) return null

  return (
    <Menu
      label={`Account: ${user.name}`}
      triggerClassName="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800 hover:bg-brand-200 cursor-pointer dark:bg-brand-900 dark:text-brand-100 dark:hover:bg-brand-800"
      trigger={user.name.charAt(0).toUpperCase()}
    >
      {(close) => (
        <>
          <div className="mb-1 border-b border-sage-200 px-3.5 pb-2.5 pt-1 dark:border-sage-800">
            <div className="text-sm font-medium text-sage-900 dark:text-sage-100">{user.name}</div>
            <div className="text-xs text-sage-500 dark:text-sage-400">{user.email}</div>
          </div>
          <MenuItem
            onSelect={() => {
              close()
              void logout()
            }}
          >
            Sign out
          </MenuItem>
        </>
      )}
    </Menu>
  )
}
