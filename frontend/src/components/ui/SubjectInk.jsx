import { subjectInk } from '../../lib/subjects'

export default function SubjectInk({ subject, children, className }) {
  return (
    <span className={className ? `inline-flex items-center gap-2 ${className}` : 'inline-flex items-center gap-2'}>
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: subjectInk(subject) }} />
      {children ?? subject}
    </span>
  )
}
