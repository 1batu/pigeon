// Linkle gelen ağ, kullanıcının kendi ağının yerine geçmeden önce sorulur.
import type { S } from "./i18n";
import type { Loaded } from "./model";
import { Dialog } from "./Pop";

type Props = { s: S; doc: Loaded; onOpen: () => void; onSaveOpen: () => void; onCancel: () => void };

export const LinkDialog = ({ s, doc, onOpen, onSaveOpen, onCancel }: Props) => (
  <Dialog label={s.linkTitle} onClose={onCancel}>
    <h2>{s.linkTitle}</h2>
    <p>{s.linkText(doc.name || doc.activity?.title || s.unnamed, doc.nodes.length)}</p>
    <p className="note">{s.linkWarning}</p>
    <div className="buttons">
      <button onClick={onCancel}>{s.linkKeep}</button>
      <button onClick={onSaveOpen}>{s.linkSaveOpen}</button>
      <button className="go" onClick={onOpen}>
        {s.linkOpen}
      </button>
    </div>
  </Dialog>
);
