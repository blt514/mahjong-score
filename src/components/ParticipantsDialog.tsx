import { useState, type FormEvent } from 'react';
import { sameName } from '../domain/rotation';
import { Dialog } from './Dialog';

/** 名前が使えるか確かめ、使えなければ理由を返す */
export function nameError(name: string, list: string[], except?: string): string | null {
  const n = name.trim();
  if (!n) return '名前を入れてください';
  if (n.length > 8) return '名前は8文字までにしてください';
  if (list.some((p) => sameName(p, n) && !(except !== undefined && sameName(p, except)))) return 'その名前はすでに登録されています';
  return null;
}

/** 参加者一覧（追加・名前の変更・削除） */
export function ParticipantsDialog({
  deg,
  participants,
  resting,
  inGame,
  onAdd,
  onRename,
  onDelete,
  onClose,
}: {
  deg: number;
  participants: string[];
  /** 休んでいる人 */
  resting: string[];
  /** 対局中に開いたか */
  inGame: boolean;
  onAdd: (name: string) => void;
  onRename: (from: string, to: string) => void;
  onDelete: (name: string) => void;
  onClose: () => void;
}) {
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const err = nameError(newName, participants);
    setAddError(err);
    if (err) return;
    onAdd(newName.trim());
    setNewName('');
  };

  const saveEdit = (e: FormEvent) => {
    e.preventDefault();
    if (editing === null) return;
    const err = nameError(editName, participants, editing);
    setEditError(err);
    if (err) return;
    if (editName.trim() !== editing) onRename(editing, editName.trim());
    setEditing(null);
  };

  return (
    <Dialog deg={deg} title={`参加者一覧（${participants.length}人）`} onClose={onClose}>
      {inGame && <p className="hint">ここで名前を変えても、今の対局の名前は変わりません。</p>}
      <form className="add-row" onSubmit={add}>
        <input
          type="text"
          placeholder="新しい参加者の名前"
          maxLength={8}
          value={newName}
          enterKeyHint="done"
          onChange={(e) => {
            setNewName(e.target.value);
            setAddError(null);
          }}
        />
        <button type="submit" className="btn primary">
          追加
        </button>
      </form>
      {addError && <p className="warning">{addError}</p>}

      {participants.length === 0 ? (
        <p className="hint">まだ参加者がいません。上の欄から追加してください。</p>
      ) : (
        <ul className="participant-list">
          {participants.map((p) => (
            <li key={p}>
              {editing === p ? (
                <form className="add-row" onSubmit={saveEdit}>
                  <input
                    type="text"
                    maxLength={8}
                    value={editName}
                    autoFocus
                    enterKeyHint="done"
                    aria-label={`${p}の新しい名前`}
                    onChange={(e) => {
                      setEditName(e.target.value);
                      setEditError(null);
                    }}
                  />
                  <button type="submit" className="btn small primary">
                    保存
                  </button>
                  <button type="button" className="btn small" onClick={() => setEditing(null)}>
                    やめる
                  </button>
                  {editError && <p className="warning">{editError}</p>}
                </form>
              ) : deleting === p ? (
                <div className="participant-row">
                  <span className="participant-name">{p}を削除しますか？</span>
                  <button type="button" className="btn small" onClick={() => setDeleting(null)}>
                    やめる
                  </button>
                  <button
                    type="button"
                    className="btn small danger"
                    onClick={() => {
                      onDelete(p);
                      setDeleting(null);
                    }}
                  >
                    削除する
                  </button>
                </div>
              ) : (
                <div className="participant-row">
                  <span className="participant-name">
                    {p}
                    {resting.some((r) => sameName(r, p)) && <span className="rest-badge">休み</span>}
                  </span>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      setEditing(p);
                      setEditName(p);
                      setEditError(null);
                      setDeleting(null);
                    }}
                  >
                    名前を変える
                  </button>
                  <button
                    type="button"
                    className="btn small"
                    aria-label={`${p}を削除`}
                    onClick={() => {
                      setDeleting(p);
                      setEditing(null);
                    }}
                  >
                    削除
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="hint">削除しても、これまでの対局の名前は変わりません。</p>
    </Dialog>
  );
}

/** 開始画面の「＋ 新しい参加者」から開く、小さな入力画面 */
export function NewParticipantDialog({
  seatLabel,
  participants,
  onAdd,
  onClose,
}: {
  seatLabel: string;
  participants: string[];
  onAdd: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const err = nameError(name, participants);
    setError(err);
    if (!err) onAdd(name.trim());
  };
  return (
    <div className="overlay small-overlay" role="dialog" aria-modal="true" aria-label="新しい参加者">
      <form className="small-dialog" onSubmit={submit}>
        <h2>新しい参加者（{seatLabel}）</h2>
        <input
          type="text"
          placeholder="名前"
          maxLength={8}
          autoFocus
          enterKeyHint="done"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        {error && <p className="warning">{error}</p>}
        <p className="hint">参加者一覧にも登録されます。</p>
        <div className="row end">
          <button type="button" className="btn" onClick={onClose}>
            やめる
          </button>
          <button type="submit" className="btn primary">
            追加
          </button>
        </div>
      </form>
    </div>
  );
}
