import Link from "next/link";
import type { PolicyProps } from "./types";

/** Política de privacidade em português do Brasil. Tradução de policy/es.tsx: as duas devem dizer o mesmo. */
export function PolicyPtBR({ contactLink, date }: PolicyProps) {
  return (
    <>
      <h1>Política de privacidade do Nexovax Libro Vivo</h1>
      <p className="muted">Vigente desde {date}.</p>

      <p>
        O Nexovax Libro Vivo («Libro Vivo», «o app») é um serviço gratuito com anúncios para ler, traduzir e conversar com seus próprios livros EPUB ou PDF, disponível na web e como
        app Android. É oferecido pela <strong>Nexovax LLC</strong> («nós»), controladora dos seus dados. Esta política explica quais dados tratamos, para quê, com quem os
        compartilhamos, por quanto tempo os guardamos e como exercer seus direitos, incluindo excluir sua conta. Para qualquer dúvida sobre privacidade, escreva para{" "}
        {contactLink}.
      </p>

      <h2>1. Resumo</h2>
      <ul>
        <li>
          Seus livros, sua leitura, suas perguntas e suas traduções são privados: não são vendidos, não são usados para anúncios e não são compartilhados com outros usuários.
        </li>
        <li>
          Somente se você der seu consentimento no app, enviamos os trechos necessários dos seus livros à <strong>FreeAI</strong> para responder perguntas, traduzir e criar
          atividades.
        </li>
        <li>
          O app Android mostra um anúncio não personalizado do <strong>Google AdMob</strong> e usa o <strong>Google Analytics para Firebase</strong> e o{" "}
          <strong>Firebase Crashlytics</strong>, que coletam dados técnicos do dispositivo, nunca o conteúdo dos seus livros.
        </li>
        <li>
          As perguntas por voz no Android usam o <strong>reconhecimento de voz do sistema Android</strong> (normalmente do Google, que pode processar o áudio em seus
          servidores); o Libro Vivo recebe apenas o texto e não grava nem guarda áudio. A leitura em voz alta usa a voz do próprio dispositivo.
        </li>
        <li>
          Você pode excluir sua conta e todos os seus dados em <em>Ajustes → Excluir conta</em> ou na <Link href="/eliminar-cuenta?lang=pt-BR">página de exclusão de conta</Link>.
        </li>
      </ul>

      <h2>2. Dados que tratamos</h2>
      <h3>Dados que você nos fornece</h3>
      <ul>
        <li>
          <strong>Conta:</strong> e-mail e senha (guardamos apenas um resumo criptográfico, nunca a senha), sua resposta à pergunta de idade («18 anos ou mais» ou «menos de
          18») e o idioma da interface.
        </li>
        <li>
          <strong>Livros:</strong> os arquivos EPUB ou PDF que você importa, sua capa, metadados (título, autor, temas), o texto extraído para lê-los e buscar neles, e as categorias
          que você cria.
        </li>
        <li>
          <strong>Uso do livro:</strong> progresso e posição de leitura, perguntas e respostas da conversa, atividades e respostas, traduções, glossários e as denúncias que você
          envia sobre traduções ou respostas da IA (com uma cópia do que foi denunciado para revisão).
        </li>
        <li>
          <strong>Perguntas por voz:</strong> o texto da pergunta que você dita, depois que você o revisa e envia, e a marca de que foi feita por voz (para a cota mensal). No
          app Android não recebemos o áudio. Se no navegador você grava uma pergunta para transcrevê-la em nosso servidor, o áudio é processado na memória e descartado em
          seguida: não é guardado.
        </li>
        <li>
          <strong>Consentimentos:</strong> se você aceitou o aviso de IA, quando, qual versão e sua confirmação de ter pelo menos 13 anos.
        </li>
      </ul>
      <h3>Dados coletados automaticamente</h3>
      <ul>
        <li>
          <strong>Servidor:</strong> endereço IP, data e hora, e dados técnicos de cada solicitação, nos registros do nosso provedor de hospedagem, para segurança e para
          resolver erros. Também guardamos métricas agregadas de funcionamento (por exemplo, quantas respostas da IA falharam), sem sua conta nem conteúdo.
        </li>
        <li>
          <strong>App Android:</strong> identificador de publicidade do dispositivo, identificador de instalação do Firebase, modelo e sistema do dispositivo, idioma, país
          aproximado, interações com o app (telas e eventos) e relatórios de falhas. Veja a seção 4.
        </li>
        <li>
          <strong>Cookie de sessão:</strong> um cookie necessário para manter sua sessão iniciada. Também guardamos em um cookie o idioma da interface que você escolhe. Não
          usamos cookies de publicidade na web.
        </li>
      </ul>
      <p>Não pedimos seu nome, telefone, localização precisa, contatos nem dados de pagamento. O Libro Vivo não tem compras nem assinaturas.</p>

      <h2>3. Para que usamos os dados</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Finalidade</th>
            <th scope="col">Dados</th>
            <th scope="col">Base legal</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Prestar o serviço: conta, biblioteca, leitor, progresso, busca, conversa, tradução e atividades</td>
            <td>Conta, livros e uso do livro</td>
            <td>Execução do serviço que você solicita</td>
          </tr>
          <tr>
            <td>Funções de IA com seus próprios livros (FreeAI)</td>
            <td>Trechos do livro, sua pergunta e histórico recente da conversa</td>
            <td>Seu consentimento, que você pode retirar em Ajustes</td>
          </tr>
          <tr>
            <td>Mostrar o anúncio que financia o serviço gratuito</td>
            <td>Identificador de publicidade, IP e dados do dispositivo (tratados pelo Google AdMob)</td>
            <td>Interesse legítimo em financiar um serviço gratuito; consentimento onde a lei exige</td>
          </tr>
          <tr>
            <td>Medir o uso do app e corrigir falhas</td>
            <td>Dados técnicos e de uso do Analytics e relatórios do Crashlytics</td>
            <td>Interesse legítimo em manter o app estável; consentimento onde a lei exige</td>
          </tr>
          <tr>
            <td>Segurança, prevenção de abusos e cumprimento legal; revisar denúncias sobre a IA</td>
            <td>Registros do servidor, denúncias</td>
            <td>Interesse legítimo e obrigações legais</td>
          </tr>
        </tbody>
      </table>
      <p>
        <strong>Nunca</strong> usamos seus livros, perguntas, respostas, traduções nem sua atividade de leitura para anúncios, nem os enviamos ao Analytics, ao Crashlytics ou
        ao AdMob. Não vendemos dados pessoais.
      </p>

      <h2>4. Com quem compartilhamos dados</h2>
      <p>Apenas com provedores de que precisamos para o serviço funcionar, cada um com sua própria política:</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Provedor</th>
            <th scope="col">O que recebe e para quê</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <strong>FreeAI</strong> (freeai.com)
            </td>
            <td>
              Somente com seu consentimento: os trechos necessários do seu livro e sua pergunta, para gerar respostas, traduções e atividades. Não recebe seu e-mail, seu nome nem
              o arquivo completo. A FreeAI escolhe automaticamente o modelo que responde e pode mudá-lo; segundo sua política, alguns provedores de modelos podem usar esse
              conteúdo para treinamento. Se você não der o consentimento, nada dos seus livros vai para a FreeAI.{" "}
              <a href="https://www.freeai.com/privacy" rel="noopener noreferrer">
                Política da FreeAI
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Google AdMob</strong> (Google LLC)
            </td>
            <td>
              No app Android: identificador de publicidade, IP e dados do dispositivo para mostrar e medir um anúncio de banner na Biblioteca. O anúncio é sempre não
              personalizado; se você indicou ter menos de 18 anos, não são solicitados anúncios. Onde a lei exige (por exemplo, no Espaço Econômico Europeu e no Reino Unido),
              pedimos seu consentimento com o formulário do Google e você pode mudá-lo em <em>Ajustes → Opções de privacidade de anúncios</em>.{" "}
              <a href="https://policies.google.com/technologies/partner-sites" rel="noopener noreferrer">
                Como o Google usa os dados
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Google Analytics para Firebase</strong> (Google LLC)
            </td>
            <td>
              No app Android: identificador de instalação, identificador de publicidade, dados do dispositivo e interações com o app, para estatísticas de uso. Nunca recebe o
              conteúdo dos seus livros, perguntas nem leituras.
            </td>
          </tr>
          <tr>
            <td>
              <strong>Firebase Crashlytics</strong> (Google LLC)
            </td>
            <td>
              No app Android: relatórios de falhas com o estado técnico do app (rastro do erro, modelo e sistema do dispositivo, memória, data) e um identificador de instalação,
              para detectar e corrigir erros. Não inclui seus livros, suas perguntas nem seu e-mail.{" "}
              <a href="https://firebase.google.com/support/privacy" rel="noopener noreferrer">
                Privacidade no Firebase
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Reconhecimento de voz do Android</strong>
            </td>
            <td>
              Quando você dita uma pergunta no app Android, o áudio é processado pelo serviço de reconhecimento de voz do seu dispositivo (normalmente do Google), que pode
              enviá-lo a seus servidores segundo sua própria política. O Libro Vivo recebe apenas o texto reconhecido; o áudio não chega aos nossos servidores e não guardamos
              gravações. Só é usado quando você toca no microfone e concede a permissão do microfone, no máximo 30 segundos por pergunta, e você pode retirar essa permissão nas
              configurações do Android.{" "}
              <a href="https://policies.google.com/privacy" rel="noopener noreferrer">
                Política de Privacidade do Google
              </a>
              .
            </td>
          </tr>
          <tr>
            <td>
              <strong>Voz para leitura em voz alta</strong>
            </td>
            <td>
              «Ouvir» usa o mecanismo de texto para fala do seu dispositivo (no Android, o das configurações do sistema; no navegador, suas vozes). As vozes «do dispositivo» não
              enviam nada. Se você escolher uma voz que exige conexão, o texto lido é enviado a quem fornece essa voz (normalmente o Google) para pronunciá-lo. Não se imita a voz
              de nenhuma pessoa.
            </td>
          </tr>
          <tr>
            <td>
              <strong>Supabase</strong>
            </td>
            <td>Hospedagem do banco de dados e do armazenamento privado de arquivos (sua conta, seus livros e tudo o que você gera no app).</td>
          </tr>
          <tr>
            <td>
              <strong>Vercel</strong>
            </td>
            <td>Hospedagem do site e do servidor do app; trata o IP e dados técnicos de cada solicitação.</td>
          </tr>
        </tbody>
      </table>
      <p>
        Também podemos revelar dados se a lei nos obrigar, para proteger direitos e a segurança dos usuários, ou a um sucessor se a Nexovax LLC se fundir ou transferir o
        serviço, que deverá respeitar esta política. Alguns provedores tratam dados fora do seu país, incluindo os Estados Unidos, com as garantias exigidas pela lei aplicável.
      </p>

      <h2>5. Por quanto tempo guardamos os dados</h2>
      <ul>
        <li>Sua conta e seus livros são guardados enquanto você tiver a conta.</li>
        <li>
          Ao <strong>excluir um livro</strong>, ele deixa de aparecer na hora e seu arquivo, texto, conversas, atividades e traduções são apagados em segundo plano, normalmente
          em minutos.
        </li>
        <li>
          Ao <strong>excluir a conta</strong>, ela é encerrada na hora e todos os seus dados e arquivos são apagados, normalmente em minutos. As cópias de segurança dos nossos
          provedores podem guardar dados por até 30 dias antes de serem sobrescritas.
        </li>
        <li>
          As denúncias sobre a IA guardam uma cópia do que foi denunciado até você excluir o livro ou a conta; depois resta apenas o motivo e a data, sem dados pessoais.
        </li>
        <li>As métricas agregadas não contêm dados pessoais. Os dados do Analytics, do Crashlytics e do AdMob são guardados segundo os prazos do Google.</li>
      </ul>

      <h2>6. Excluir sua conta e seus dados</h2>
      <p>
        Pelo app: <em>Ajustes → Excluir conta</em>, com sua senha. Sem o app: na <Link href="/eliminar-cuenta?lang=pt-BR">página de exclusão de conta</Link>, com seu e-mail e
        senha. Se não lembrar a senha, escreva para {contactLink} a partir do e-mail da conta. São apagados sua conta, seus livros, o progresso, as conversas, as atividades,
        as traduções, os glossários, as categorias e os consentimentos. Para apagar os dados do Analytics associados ao seu dispositivo, você também pode redefinir o
        identificador de publicidade nas configurações do Android.
      </p>

      <h2>7. Seus direitos</h2>
      <p>
        Dependendo de onde você mora, pode pedir acesso aos seus dados, corrigi-los, apagá-los, recebê-los em formato portável, opor-se ou limitar seu tratamento e retirar seu
        consentimento a qualquer momento (sem afetar o que foi feito antes). Escreva para {contactLink}; responderemos em no máximo 30 dias. Você também pode reclamar à
        autoridade de proteção de dados do seu país (no Brasil, a ANPD).
      </p>

      <h2>8. Menores</h2>
      <p>
        O Libro Vivo não é direcionado a menores de 13 anos e não coletamos dados deles conscientemente. As funções de IA com livros próprios exigem confirmar ter pelo menos 13
        anos. Se você indicar que tem menos de 18 anos, não são solicitados anúncios. Se acredita que um menor de 13 anos nos forneceu dados, escreva para nós e os apagaremos.
      </p>

      <h2>9. Segurança</h2>
      <p>
        Usamos conexões criptografadas (HTTPS), senhas guardadas com um algoritmo de resumo robusto (scrypt), armazenamento privado de arquivos e controles no servidor que
        impedem que uma conta acesse dados de outra. Nenhum sistema é infalível; se detectarmos uma violação que afete você, avisaremos conforme exigir a lei.
      </p>

      <h2>10. Mudanças nesta política</h2>
      <p>
        Se mudarmos esta política, publicaremos a nova versão aqui com sua data. Se a mudança afetar como seus livros são usados com a IA, pediremos seu consentimento
        novamente no app. Esta política também está disponível em espanhol, inglês e francês; a versão em espanhol é a original e prevalece se houver diferenças.
      </p>

      <h2>11. Contato</h2>
      <p>Nexovax LLC · Privacidade do Nexovax Libro Vivo · {contactLink}</p>
    </>
  );
}
