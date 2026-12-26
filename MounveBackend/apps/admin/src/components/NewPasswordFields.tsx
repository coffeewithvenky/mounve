import { Field } from "./ui";

export function NewPasswordFields(props: {
  password: string;
  repeat: string;
  onPassword: (value: string) => void;
  onRepeat: (value: string) => void;
}) {
  return (
    <>
      <Field label="New password" hint="At least 8 characters, with a capital letter, a small letter, a number and a symbol.">
        {(id, hintId) => (
          <input id={id} aria-describedby={hintId} type="password" autoComplete="new-password" required minLength={8} value={props.password} onChange={(e) => props.onPassword(e.target.value)} />
        )}
      </Field>
      <Field label="New password again">
        {(id) => <input id={id} type="password" autoComplete="new-password" required value={props.repeat} onChange={(e) => props.onRepeat(e.target.value)} />}
      </Field>
    </>
  );
}
