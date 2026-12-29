import { personColor, type PersonHere } from '../lib/liveEvents'

const MAX_SHOWN = 4

/** The other people who have this file open. */
export function PeopleHere({ people }: { people: PersonHere[] }) {
  if (people.length === 0) return null
  const hidden = people.slice(MAX_SHOWN)
  return (
    <ul aria-label="People here now" className="flex shrink-0 -space-x-1.5 pr-1">
      {people.slice(0, MAX_SHOWN).map((person) => (
        <li
          key={person.user_id}
          title={`${person.name} has this open`}
          style={{ backgroundColor: personColor(person.user_id) }}
          className="flex size-8 items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white dark:border-sage-900"
        >
          <span aria-hidden="true">{person.name.charAt(0).toUpperCase()}</span>
          <span className="sr-only">{person.name}</span>
        </li>
      ))}
      {hidden.length > 0 && (
        <li
          title={hidden.map((person) => person.name).join(', ')}
          className="flex size-8 items-center justify-center rounded-full border-2 border-white bg-sage-600 text-xs font-semibold text-white dark:border-sage-900"
        >
          +{hidden.length}
        </li>
      )}
    </ul>
  )
}
