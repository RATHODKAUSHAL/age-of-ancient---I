import { type Cost, RESOURCE_NAMES, RESOURCES, type Resource, shortOf, type Stock } from '../sim/defs';
import { iconUrl } from './icons';

/** The symbol that stands for a material. It is named for screen readers and on hover. */
export function Icon({ resource }: { resource: Resource }) {
  return <img className="icon" src={iconUrl(resource)} alt={RESOURCE_NAMES[resource]} title={RESOURCE_NAMES[resource]} />;
}

/** The parts of a price the village cannot pay, such as "wood,stone". */
export const missing = (stock: Stock, cost: Cost) => shortOf(stock, cost).join();

export function Price({ cost, short }: { cost: Cost; short: string }) {
  return (
    <span className="price">
      {RESOURCES.filter((r) => cost[r]).map((r) => (
        <span key={r} className={short.split(',').includes(r) ? 'short' : ''}>
          <Icon resource={r} />
          {cost[r]}
        </span>
      ))}
    </span>
  );
}
