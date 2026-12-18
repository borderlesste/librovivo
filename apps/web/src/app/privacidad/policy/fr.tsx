import Link from "next/link";
import type { PolicyProps } from "./types";

/** Politique de confidentialité en français. Traduction de policy/es.tsx : les deux doivent dire la même chose. */
export function PolicyFr({ contactLink, date }: PolicyProps) {
  return (
    <>
      <h1>Politique de confidentialité de Nexovax Libro Vivo</h1>
      <p className="muted">En vigueur depuis le {date}.</p>

      <p>
        Nexovax Libro Vivo (« Libro Vivo », « l’application ») est un service gratuit financé par la publicité qui permet de lire, traduire et discuter avec vos propres livres
        EPUB ou PDF, disponible sur le web et en application Android. Il est proposé par <strong>Nexovax LLC</strong> (« nous »), responsable du traitement de vos données. Cette
        politique explique quelles données nous traitons, pourquoi, avec qui nous les partageons, combien de temps nous les conservons et comment exercer vos droits, y compris
        supprimer votre compte. Pour toute question relative à la confidentialité, écrivez-nous à {contactLink}.
      </p>

      <h2>1. Résumé</h2>
      <ul>
        <li>
          Vos livres, votre lecture, vos questions et vos traductions sont privés : ils ne sont pas vendus, ne sont pas utilisés pour la publicité et ne sont pas partagés avec
          d’autres utilisateurs.
        </li>
        <li>
          Uniquement si vous donnez votre consentement dans l’application, nous envoyons les extraits nécessaires de vos livres à <strong>FreeAI</strong> pour répondre aux
          questions, traduire et créer des activités.
        </li>
        <li>
          L’application Android affiche une annonce non personnalisée de <strong>Google AdMob</strong> et utilise <strong>Google Analytics pour Firebase</strong> et{" "}
          <strong>Firebase Crashlytics</strong>, qui collectent des données techniques de l’appareil, jamais le contenu de vos livres.
        </li>
        <li>
          Les questions vocales sur Android utilisent la <strong>reconnaissance vocale du système Android</strong> (généralement celle de Google, qui peut traiter l’audio sur
          ses serveurs) ; Libro Vivo reçoit uniquement le texte et n’enregistre ni ne conserve l’audio. La lecture à voix haute utilise la voix de l’appareil lui-même.
        </li>
        <li>
          Vous pouvez supprimer votre compte et toutes vos données depuis <em>Réglages → Supprimer le compte</em> ou sur{" "}
          <Link href="/eliminar-cuenta?lang=fr">la page de suppression de compte</Link>.
        </li>
      </ul>

      <h2>2. Données que nous traitons</h2>
      <h3>Données que vous nous fournissez</h3>
      <ul>
        <li>
          <strong>Compte :</strong> adresse e-mail et mot de passe (nous ne conservons qu’une empreinte chiffrée, jamais le mot de passe), votre réponse à la question sur l’âge
          (« 18 ans ou plus » ou « moins de 18 ans ») et la langue de l’interface.
        </li>
        <li>
          <strong>Livres :</strong> les fichiers EPUB ou PDF que vous importez, leur couverture, leurs métadonnées (titre, auteur, sujets), le texte extrait pour les lire et y
          rechercher, et les catégories que vous créez.
        </li>
        <li>
          <strong>Utilisation des livres :</strong> progression et position de lecture, questions et réponses de la conversation, activités et réponses, traductions,
          glossaires et les signalements que vous envoyez sur des traductions ou des réponses de l’IA (avec une copie du contenu signalé pour vérification).
        </li>
        <li>
          <strong>Questions vocales :</strong> le texte de la question que vous dictez, après que vous l’avez vérifiée et envoyée, et l’indication qu’elle a été posée à voix
          haute (pour le quota mensuel). Dans l’application Android, nous ne recevons pas l’audio. Si, dans le navigateur, vous enregistrez une question pour qu’elle soit
          transcrite sur notre serveur, l’audio est traité en mémoire et supprimé aussitôt : il n’est pas conservé.
        </li>
        <li>
          <strong>Consentements :</strong> si vous avez accepté l’avis sur l’IA, quand, quelle version, et votre confirmation d’avoir au moins 13 ans.
        </li>
      </ul>
      <h3>Données collectées automatiquement</h3>
      <ul>
        <li>
          <strong>Serveur :</strong> adresse IP, date et heure, et données techniques de chaque requête, dans les journaux de notre hébergeur, pour la sécurité et la résolution
          des erreurs. Nous conservons aussi des statistiques agrégées de fonctionnement (par exemple, combien de réponses de l’IA ont échoué), sans compte ni contenu.
        </li>
        <li>
          <strong>Application Android :</strong> identifiant publicitaire de l’appareil, identifiant d’installation Firebase, modèle et système de l’appareil, langue, pays
          approximatif, interactions avec l’application (écrans et événements) et rapports de plantage. Voir la section 4.
        </li>
        <li>
          <strong>Cookie de session :</strong> un cookie nécessaire pour vous garder connecté. Nous mémorisons aussi dans un cookie la langue de l’interface que vous choisissez.
          Nous n’utilisons pas de cookies publicitaires sur le web.
        </li>
      </ul>
      <p>
        Nous ne demandons ni votre nom, ni votre téléphone, ni votre position précise, ni vos contacts, ni vos données de paiement. Libro Vivo ne comporte ni achats ni
        abonnements.
      </p>

      <h2>3. À quoi servent les données</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Finalité</th>
            <th scope="col">Données</th>
            <th scope="col">Base légale</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Fournir le service : compte, bibliothèque, liseuse, progression, recherche, conversation, traduction et activités</td>
            <td>Compte, livres et utilisation des livres</td>
            <td>Exécution du service que vous demandez</td>
          </tr>
          <tr>
            <td>Fonctions d’IA avec vos propres livres (FreeAI)</td>
            <td>Extraits du livre, votre question et historique récent de la conversation</td>
            <td>Votre consentement, que vous pouvez retirer dans Réglages</td>
          </tr>
          <tr>
            <td>Afficher l’annonce qui finance le service gratuit</td>
            <td>Identifiant publicitaire, IP et données de l’appareil (traités par Google AdMob)</td>
            <td>Intérêt légitime à financer un service gratuit ; consentement lorsque la loi l’exige</td>
          </tr>
          <tr>
            <td>Mesurer l’utilisation de l’application et corriger les plantages</td>
            <td>Données techniques et d’utilisation d’Analytics et rapports de Crashlytics</td>
            <td>Intérêt légitime à maintenir l’application stable ; consentement lorsque la loi l’exige</td>
          </tr>
          <tr>
            <td>Sécurité, prévention des abus et respect de la loi ; examen des signalements sur l’IA</td>
            <td>Journaux du serveur, signalements</td>
            <td>Intérêt légitime et obligations légales</td>
          </tr>
        </tbody>
      </table>
      <p>
        Nous n’utilisons <strong>jamais</strong> vos livres, questions, réponses, traductions ni votre activité de lecture à des fins publicitaires, et nous ne les envoyons ni à
        Analytics, ni à Crashlytics, ni à AdMob. Nous ne vendons pas de données personnelles.
      </p>

      <h2>4. Avec qui nous partageons des données</h2>
      <p>Uniquement avec les prestataires nécessaires au fonctionnement du service, chacun ayant sa propre politique :</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Prestataire</th>
            <th scope="col">Ce qu’il reçoit et pourquoi</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <strong>FreeAI</strong> (freeai.com)
            </td>
            <td>
              Uniquement avec votre consentement : les extraits nécessaires de votre livre et votre question, pour générer des réponses, des traductions et des activités. Il ne
              reçoit ni votre e-mail, ni votre nom, ni le fichier complet. FreeAI choisit automatiquement le modèle qui répond et peut le changer ; selon sa politique, certains
              fournisseurs de modèles peuvent utiliser ce contenu pour l’entraînement. Si vous ne donnez pas votre consentement, rien de vos livres n’est envoyé à FreeAI.{" "}
              <a href="https://www.freeai.com/privacy" rel="noopener noreferrer">
                Politique de FreeAI
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Google AdMob</strong> (Google LLC)
            </td>
            <td>
              Dans l’application Android : identifiant publicitaire, IP et données de l’appareil pour afficher et mesurer une bannière publicitaire dans la Bibliothèque.
              L’annonce n’est jamais personnalisée ; si vous avez indiqué avoir moins de 18 ans, aucune annonce n’est demandée. Lorsque la loi l’exige (par exemple dans
              l’Espace économique européen et au Royaume-Uni), nous vous demandons votre consentement avec le formulaire de Google, et vous pouvez le modifier dans{" "}
              <em>Réglages → Options de confidentialité des annonces</em>.{" "}
              <a href="https://policies.google.com/technologies/partner-sites" rel="noopener noreferrer">
                Comment Google utilise les données
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Google Analytics pour Firebase</strong> (Google LLC)
            </td>
            <td>
              Dans l’application Android : identifiant d’installation, identifiant publicitaire, données de l’appareil et interactions avec l’application, pour des statistiques
              d’utilisation. Il ne reçoit jamais le contenu de vos livres, de vos questions ni de vos lectures.
            </td>
          </tr>
          <tr>
            <td>
              <strong>Firebase Crashlytics</strong> (Google LLC)
            </td>
            <td>
              Dans l’application Android : rapports de plantage avec l’état technique de l’application (trace de l’erreur, modèle et système de l’appareil, mémoire, date) et un
              identifiant d’installation, pour détecter et corriger les erreurs. Ils n’incluent ni vos livres, ni vos questions, ni votre e-mail.{" "}
              <a href="https://firebase.google.com/support/privacy" rel="noopener noreferrer">
                Confidentialité dans Firebase
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Reconnaissance vocale d’Android</strong>
            </td>
            <td>
              Lorsque vous dictez une question dans l’application Android, l’audio est traité par le service de reconnaissance vocale de votre appareil (généralement celui de
              Google), qui peut l’envoyer à ses serveurs selon sa propre politique. Libro Vivo reçoit uniquement le texte reconnu ; l’audio n’atteint pas nos serveurs et nous ne
              conservons aucun enregistrement. Elle n’est utilisée que lorsque vous touchez le micro et accordez l’autorisation du micro, 30 secondes au maximum par question, et
              vous pouvez retirer cette autorisation dans les réglages d’Android.{" "}
              <a href="https://policies.google.com/privacy" rel="noopener noreferrer">
                Règles de confidentialité de Google
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Voix pour la lecture à voix haute</strong>
            </td>
            <td>
              « Écouter » utilise le moteur de synthèse vocale de votre appareil (sur Android, celui des réglages du système ; dans le navigateur, ses voix). Les voix « de
              l’appareil » n’envoient rien. Si vous choisissez une voix qui nécessite une connexion, le texte lu est envoyé au fournisseur de cette voix (généralement Google)
              pour être prononcé. La voix d’aucune personne réelle n’est imitée.
            </td>
          </tr>
          <tr>
            <td>
              <strong>Supabase</strong>
            </td>
            <td>Hébergement de la base de données et du stockage privé des fichiers (votre compte, vos livres et tout ce que vous créez dans l’application).</td>
          </tr>
          <tr>
            <td>
              <strong>Vercel</strong>
            </td>
            <td>Hébergement du site web et du serveur de l’application ; traite l’IP et les données techniques de chaque requête.</td>
          </tr>
        </tbody>
      </table>
      <p>
        Nous pouvons aussi divulguer des données si la loi nous y oblige, pour protéger les droits et la sécurité des utilisateurs, ou à un successeur si Nexovax LLC fusionne
        ou cède le service, qui devra respecter cette politique. Certains prestataires traitent des données hors de votre pays, notamment aux États-Unis, avec les garanties
        exigées par la loi applicable.
      </p>

      <h2>5. Durée de conservation des données</h2>
      <ul>
        <li>Votre compte et vos livres sont conservés tant que vous avez le compte.</li>
        <li>
          Lorsque vous <strong>supprimez un livre</strong>, il disparaît immédiatement et son fichier, son texte, ses conversations, ses activités et ses traductions sont
          effacés en arrière-plan, généralement en quelques minutes.
        </li>
        <li>
          Lorsque vous <strong>supprimez votre compte</strong>, il est fermé immédiatement et toutes ses données et tous ses fichiers sont effacés, généralement en quelques
          minutes. Les sauvegardes de nos prestataires peuvent conserver des données jusqu’à 30 jours avant d’être écrasées.
        </li>
        <li>
          Les signalements sur l’IA conservent une copie du contenu signalé jusqu’à ce que vous supprimiez le livre ou le compte ; ensuite, seuls le motif et la date
          subsistent, sans données personnelles.
        </li>
        <li>
          Les statistiques agrégées ne contiennent pas de données personnelles. Les données d’Analytics, de Crashlytics et d’AdMob sont conservées selon les durées de Google.
        </li>
      </ul>

      <h2>6. Supprimer votre compte et vos données</h2>
      <p>
        Depuis l’application : <em>Réglages → Supprimer le compte</em>, avec votre mot de passe. Sans l’application : sur{" "}
        <Link href="/eliminar-cuenta?lang=fr">la page de suppression de compte</Link>, avec votre e-mail et votre mot de passe. Si vous ne vous souvenez plus de votre mot de
        passe, écrivez à {contactLink} depuis l’adresse e-mail du compte. Sont supprimés votre compte, vos livres, la progression, les conversations, les activités, les
        traductions, les glossaires, les catégories et les consentements. Pour effacer les données d’Analytics associées à votre appareil, vous pouvez aussi réinitialiser
        l’identifiant publicitaire dans les réglages d’Android.
      </p>

      <h2>7. Vos droits</h2>
      <p>
        Selon votre lieu de résidence, vous pouvez demander l’accès à vos données, leur rectification, leur effacement, leur portabilité, vous opposer à leur traitement ou le
        limiter, et retirer votre consentement à tout moment (sans remettre en cause ce qui a été fait auparavant). Écrivez-nous à {contactLink} ; nous répondrons dans un délai
        maximal de 30 jours. Vous pouvez également introduire une réclamation auprès de l’autorité de protection des données de votre pays.
      </p>

      <h2>8. Mineurs</h2>
      <p>
        Libro Vivo ne s’adresse pas aux enfants de moins de 13 ans et nous ne collectons pas sciemment leurs données. Les fonctions d’IA avec vos propres livres exigent de
        confirmer avoir au moins 13 ans. Si vous indiquez avoir moins de 18 ans, aucune annonce n’est demandée. Si vous pensez qu’un enfant de moins de 13 ans nous a fourni des
        données, écrivez-nous et nous les supprimerons.
      </p>

      <h2>9. Sécurité</h2>
      <p>
        Nous utilisons des connexions chiffrées (HTTPS), des mots de passe stockés avec un algorithme de hachage robuste (scrypt), un stockage privé des fichiers et des
        contrôles côté serveur qui empêchent un compte d’accéder aux données d’un autre. Aucun système n’est infaillible ; si nous détectons une violation qui vous concerne,
        nous vous en informerons comme l’exige la loi.
      </p>

      <h2>10. Modifications de cette politique</h2>
      <p>
        Si nous modifions cette politique, nous publierons ici la nouvelle version avec sa date. Si la modification concerne la façon dont vos livres sont utilisés avec l’IA,
        nous vous redemanderons votre consentement dans l’application. Cette politique est aussi disponible en espagnol, en anglais et en portugais ; la version espagnole est
        l’originale et prévaut en cas de divergence.
      </p>

      <h2>11. Contact</h2>
      <p>Nexovax LLC · Confidentialité de Nexovax Libro Vivo · {contactLink}</p>
    </>
  );
}
