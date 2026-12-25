import { type Credit, PHOTOS, type PhotoName, photoUrl } from '../story/photos';

export function CreditLine({ credit }: { credit: Credit }) {
  return (
    <small className="credit">
      <a href={credit.page} target="_blank" rel="noreferrer">Photo</a>: {credit.author},{' '}
      {credit.licenceUrl ? <a href={credit.licenceUrl} target="_blank" rel="noreferrer">{credit.licence}</a> : credit.licence}
    </small>
  );
}

export function Photo({ name }: { name: PhotoName }) {
  const photo = PHOTOS[name];
  return (
    <figure>
      <img src={photoUrl(name)} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" />
      <figcaption>{photo.alt}. <CreditLine credit={photo} /></figcaption>
    </figure>
  );
}
