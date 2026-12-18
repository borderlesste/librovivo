import Link from "next/link";
import type { PolicyProps } from "./types";

/** Privacy policy in English. Translation of policy/es.tsx: keep both saying the same thing. */
export function PolicyEn({ contactLink, date }: PolicyProps) {
  return (
    <>
      <h1>Nexovax Libro Vivo Privacy Policy</h1>
      <p className="muted">Effective {date}.</p>

      <p>
        Nexovax Libro Vivo (“Libro Vivo”, “the app”) is a free, ad-supported service for reading, translating and talking with your own EPUB or PDF books, available on the web and as
        an Android app. It is provided by <strong>Nexovax LLC</strong> (“we”), the controller of your data. This policy explains what data we process, why, who we share it
        with, how long we keep it and how to exercise your rights, including deleting your account. For any privacy question, write to us at {contactLink}.
      </p>

      <h2>1. Summary</h2>
      <ul>
        <li>Your books, your reading, your questions and your translations are private: they are not sold, not used for ads and not shared with other users.</li>
        <li>
          Only if you give your consent in the app do we send the necessary excerpts of your books to <strong>FreeAI</strong> to answer questions, translate and create
          activities.
        </li>
        <li>
          The Android app shows a non-personalized ad from <strong>Google AdMob</strong> and uses <strong>Google Analytics for Firebase</strong> and{" "}
          <strong>Firebase Crashlytics</strong>, which collect technical device data, never the content of your books.
        </li>
        <li>
          Voice questions on Android use the <strong>Android system speech recognition</strong> (usually Google’s, which may process the audio on its servers); Libro Vivo only
          receives the text and does not record or keep audio. Reading aloud uses the device’s own voice.
        </li>
        <li>
          You can delete your account and all your data from <em>Settings → Delete account</em> or on <Link href="/eliminar-cuenta?lang=en">the account deletion page</Link>.
        </li>
      </ul>

      <h2>2. Data we process</h2>
      <h3>Data you give us</h3>
      <ul>
        <li>
          <strong>Account:</strong> email address and password (we only store a hashed digest, never the password), your answer to the age question (“18 or older” or “under
          18”) and the interface language.
        </li>
        <li>
          <strong>Books:</strong> the EPUB or PDF files you import, their cover, metadata (title, author, subjects), the text extracted to read and search it, and the categories you
          create.
        </li>
        <li>
          <strong>Book usage:</strong> reading progress and position, conversation questions and answers, activities and answers, translations, glossaries and the reports you
          send about translations or AI answers (with a copy of what you reported so it can be reviewed).
        </li>
        <li>
          <strong>Voice questions:</strong> the text of the question you dictate, after you review and send it, and a flag saying it was asked by voice (for the monthly
          allowance). In the Android app we do not receive the audio. If in the browser you record a question to be transcribed on our server, the audio is processed in memory
          and discarded right away: it is not stored.
        </li>
        <li>
          <strong>Consents:</strong> whether you accepted the AI notice, when, which version, and your confirmation that you are at least 13.
        </li>
      </ul>
      <h3>Data collected automatically</h3>
      <ul>
        <li>
          <strong>Server:</strong> IP address, date and time, and technical data about each request, in our hosting provider’s logs, for security and troubleshooting. We also
          keep aggregated operating metrics (for example, how many AI answers failed), which carry no account or content.
        </li>
        <li>
          <strong>Android app:</strong> the device’s advertising ID, Firebase installation ID, device model and operating system, language, approximate country, interactions
          with the app (screens and events) and crash reports. See section 4.
        </li>
        <li>
          <strong>Session cookie:</strong> a cookie needed to keep you signed in. We also remember the interface language you choose in a cookie. We do not use advertising
          cookies on the web.
        </li>
      </ul>
      <p>We do not ask for your name, phone number, precise location, contacts or payment details. Libro Vivo has no purchases or subscriptions.</p>

      <h2>3. Why we use the data</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Purpose</th>
            <th scope="col">Data</th>
            <th scope="col">Legal basis</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Providing the service: account, library, reader, progress, search, conversation, translation and activities</td>
            <td>Account, books and book usage</td>
            <td>Performance of the service you request</td>
          </tr>
          <tr>
            <td>AI features with your own books (FreeAI)</td>
            <td>Book excerpts, your question and recent conversation history</td>
            <td>Your consent, which you can withdraw in Settings</td>
          </tr>
          <tr>
            <td>Showing the ad that funds the free service</td>
            <td>Advertising ID, IP and device data (processed by Google AdMob)</td>
            <td>Legitimate interest in funding a free service; consent where the law requires it</td>
          </tr>
          <tr>
            <td>Measuring app usage and fixing crashes</td>
            <td>Technical and usage data from Analytics and Crashlytics reports</td>
            <td>Legitimate interest in keeping the app stable; consent where the law requires it</td>
          </tr>
          <tr>
            <td>Security, abuse prevention and legal compliance; reviewing AI reports</td>
            <td>Server logs, reports</td>
            <td>Legitimate interest and legal obligations</td>
          </tr>
        </tbody>
      </table>
      <p>
        We <strong>never</strong> use your books, questions, answers, translations or reading activity for ads, nor do we send them to Analytics, Crashlytics or AdMob. We do
        not sell personal data.
      </p>

      <h2>4. Who we share data with</h2>
      <p>Only with providers we need to make the service work, each with its own policy:</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Provider</th>
            <th scope="col">What it receives and why</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <strong>FreeAI</strong> (freeai.com)
            </td>
            <td>
              Only with your consent: the necessary excerpts of your book and your question, to generate answers, translations and activities. It does not receive your email,
              your name or the full file. FreeAI automatically chooses the model that answers and may change it; according to its policy, some model providers may use that
              content for training. If you do not give consent, nothing from your books goes to FreeAI.{" "}
              <a href="https://www.freeai.com/privacy" rel="noopener noreferrer">
                FreeAI policy
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Google AdMob</strong> (Google LLC)
            </td>
            <td>
              In the Android app: advertising ID, IP and device data to show and measure a banner ad in the Library. The ad is always non-personalized; if you said you are
              under 18, no ads are requested. Where the law requires it (for example, in the European Economic Area and the United Kingdom), we ask for your consent with
              Google’s form and you can change it in <em>Settings → Ad privacy options</em>.{" "}
              <a href="https://policies.google.com/technologies/partner-sites" rel="noopener noreferrer">
                How Google uses data
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Google Analytics for Firebase</strong> (Google LLC)
            </td>
            <td>
              In the Android app: installation ID, advertising ID, device data and interactions with the app, for usage statistics. It never receives the content of your books,
              questions or reading.
            </td>
          </tr>
          <tr>
            <td>
              <strong>Firebase Crashlytics</strong> (Google LLC)
            </td>
            <td>
              In the Android app: crash reports with the app’s technical state (error trace, device model and system, memory, date) and an installation ID, to detect and fix
              errors. It does not include your books, your questions or your email.{" "}
              <a href="https://firebase.google.com/support/privacy" rel="noopener noreferrer">
                Privacy in Firebase
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Android speech recognition</strong>
            </td>
            <td>
              When you dictate a question in the Android app, the audio is processed by your device’s speech recognition service (usually Google’s), which may send it to its
              servers under its own policy. Libro Vivo only receives the recognized text; the audio does not reach our servers and we keep no recordings. It is only used when
              you tap the microphone and grant the microphone permission, for at most 30 seconds per question, and you can revoke that permission in Android settings.{" "}
              <a href="https://policies.google.com/privacy" rel="noopener noreferrer">
                Google Privacy Policy
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Read-aloud voice</strong>
            </td>
            <td>
              “Listen” uses your device’s text-to-speech engine (on Android, the one in system settings; in the browser, its voices). “On device” voices send nothing. If you
              choose a voice that needs a connection, the text being read is sent to whoever provides that voice (usually Google) to pronounce it. No real person’s voice is
              imitated.
            </td>
          </tr>
          <tr>
            <td>
              <strong>Supabase</strong>
            </td>
            <td>Hosting of the database and private file storage (your account, your books and everything you create in the app).</td>
          </tr>
          <tr>
            <td>
              <strong>Vercel</strong>
            </td>
            <td>Hosting of the website and the app’s server; it processes the IP and technical data of each request.</td>
          </tr>
        </tbody>
      </table>
      <p>
        We may also disclose data if required by law, to protect the rights and safety of users, or to a successor if Nexovax LLC merges or transfers the service, which must
        respect this policy. Some providers process data outside your country, including in the United States, with the safeguards required by applicable law.
      </p>

      <h2>5. How long we keep data</h2>
      <ul>
        <li>Your account and your books are kept for as long as you have the account.</li>
        <li>
          When you <strong>delete a book</strong>, it disappears immediately and its file, text, conversations, activities and translations are erased in the background,
          usually within minutes.
        </li>
        <li>
          When you <strong>delete your account</strong>, it is closed immediately and all its data and files are erased, usually within minutes. Our providers’ backups may
          keep data for up to 30 days before being overwritten.
        </li>
        <li>AI reports keep a copy of what was reported until you delete the book or the account; after that only the reason and the date remain, without personal data.</li>
        <li>Aggregated metrics contain no personal data. Analytics, Crashlytics and AdMob data is kept according to Google’s retention periods.</li>
      </ul>

      <h2>6. Deleting your account and your data</h2>
      <p>
        From the app: <em>Settings → Delete account</em>, with your password. Without the app: on <Link href="/eliminar-cuenta?lang=en">the account deletion page</Link>, with
        your email and password. If you don’t remember your password, write to {contactLink} from the account’s email address. Your account, books, progress, conversations,
        activities, translations, glossaries, categories and consents are deleted. To delete the Analytics data associated with your device, you can also reset the
        advertising ID in Android settings.
      </p>

      <h2>7. Your rights</h2>
      <p>
        Depending on where you live, you can request access to your data, correct it, delete it, receive it in a portable format, object to or restrict its processing, and
        withdraw your consent at any time (without affecting what was done before). Write to us at {contactLink}; we will reply within 30 days at most. You can also lodge a
        complaint with the data protection authority in your country.
      </p>

      <h2>8. Children</h2>
      <p>
        Libro Vivo is not directed at children under 13 and we do not knowingly collect their data. AI features with your own books require confirming you are at least 13.
        If you say you are under 18, no ads are requested. If you believe a child under 13 has given us data, write to us and we will delete it.
      </p>

      <h2>9. Security</h2>
      <p>
        We use encrypted connections (HTTPS), passwords stored with a strong hashing algorithm (scrypt), private file storage and server-side controls that prevent one account
        from accessing another’s data. No system is infallible; if we detect a breach that affects you, we will notify you as the law requires.
      </p>

      <h2>10. Changes to this policy</h2>
      <p>
        If we change this policy, we will publish the new version here with its date. If the change affects how your books are used with AI, we will ask for your consent
        again in the app. This policy is also available in Spanish, French and Portuguese; the Spanish version is the original, and it prevails if there is any discrepancy.
      </p>

      <h2>11. Contact</h2>
      <p>Nexovax LLC · Nexovax Libro Vivo Privacy · {contactLink}</p>
    </>
  );
}
