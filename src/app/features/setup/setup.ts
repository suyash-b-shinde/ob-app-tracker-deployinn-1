import { Component } from '@angular/core';

@Component({
  selector: 'app-setup',
  template: `
    <div class="auth-wrap">
      <div class="card auth-card">
        <h1>Setup required</h1>
        <p>This build has no Supabase publishable key configured, so data cannot be loaded or saved. The app will not fall back to local storage.</p>
        <ol>
          <li>Copy <code>.env.example</code> to <code>.env</code> in the project root.</li>
          <li>Set <code>SUPABASE_PUBLISHABLE_KEY</code> to the project's <strong>publishable</strong> key (Connect or API Keys in the Supabase dashboard).</li>
          <li>Restart <code>npm start</code>. Do not add service_role keys or database passwords.</li>
        </ol>
        <p class="small muted">See README.md for the full setup, including migrations and Auth settings.</p>
      </div>
    </div>
  `,
})
export class SetupComponent {}
