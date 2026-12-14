import { CheckIcon } from './Icons';

/** `.checklist` list with tick icons. `items` are strings or React nodes. */
export default function Checklist({ items = [], className = 'checklist', iconFill = 'white', itemClassName }) {
  if (!items.length) return null;
  return (
    <ul role="list" className={className}>
      {items.map((item, i) => (
        <li className="featured-checklist" key={typeof item === 'string' ? item : i}>
          <div className="checklist-icon">
            <div className="icon-16">
              <CheckIcon fill={iconFill} />
            </div>
          </div>
          <div className={itemClassName}>{item}</div>
        </li>
      ))}
    </ul>
  );
}
