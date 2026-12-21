export default async function Login({ searchParams }: { searchParams: Promise<{ bad?: string }> }) {
  const { bad } = await searchParams;
  return (
    <main className="login">
      <form method="post" action="/api/login">
        <h1>Isle stats</h1>
        <input name="password" type="password" placeholder="Password" autoFocus autoComplete="current-password" aria-label="Password" />
        {bad ? <p className="err">That is not the password.</p> : null}
        <button type="submit">Sign in</button>
      </form>
    </main>
  );
}
