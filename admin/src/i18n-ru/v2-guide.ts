/** Russian for the Guide screen at /v2/. Keys are the English strings passed to t(); `{name}` is filled in by the screen. */
export const ru: Record<string, string> = {
  "Guide · {count} steps": "Инструкция · {count} шагов",
  "How to use JobRadar": "Как пользоваться JobRadar",
  "From the first run to comparing models. Steps 3 and 8 are for the master only; the rest is for everyone.":
    "От первого прогона до сравнения моделей. Шаги 3 и 8 нужны только мастеру, остальное — каждому.",

  "Your AI": "Свой AI",
  "Connect your own AI": "Подключи свой AI",
  "Claude, ChatGPT and other AI apps can read your jobs and keep your applications for you. The link is the same for everyone: {link}. It is also in {profile} → “{card}”, with a copy button.":
    "Claude, ChatGPT и другие AI-приложения могут читать твои вакансии и вести за тебя отклики. Ссылка одна для всех: {link}. Она же есть в «{profile}» → «{card}», с кнопкой копирования.",
  "The master turns it on per person: Settings → Users → the MCP tick. Without it the connection is refused.":
    "Мастер включает это каждому отдельно: Настройки → Пользователи → галочка MCP. Без неё подключение не пройдёт.",
  "The master turns it on for you. Until then the card in Profile says so.":
    "Включает это мастер. Пока не включил, карточка в Профиле так и пишет.",
  "Claude (web, desktop or phone): Settings → Connectors → Add custom connector, paste the link and press Connect.":
    "Claude (сайт, компьютер или телефон): Настройки → Коннекторы → Добавить свой коннектор, вставь ссылку и нажми «Подключить».",
  "A JobRadar page opens: enter your JobRadar token and tick what the AI may do. The token stays with JobRadar.":
    "Откроется страница JobRadar: введи свой токен JobRadar и отметь, что AI можно делать. Токен остаётся у JobRadar.",
  "Claude Code: {command}, then {mcp} to sign in.": "Claude Code: {command}, затем {mcp}, чтобы войти.",
  "ChatGPT, Cursor and other apps: add a remote MCP server with the same link; they sign in the same way.":
    "ChatGPT, Cursor и другие приложения: добавь удалённый MCP-сервер по той же ссылке, вход такой же.",
  "Then ask in the chat: “Show my best new jobs this week”, “Mark Acme as applied and add the screening on Friday”. The AI sees only your data and writes its own notes into Claude's comment, not into yours.":
    "Дальше просто проси в чате: «Покажи лучшие новые вакансии за неделю», «Отметь отклик в Acme и добавь скрининг в пятницу». AI видит только твои данные и пишет свои заметки в комментарий Claude, а не в твои.",
  "Create a job review task in your AI: “{copy}” copies a ready task. Paste it into a chat with your AI once. It asks whether to judge jobs by your JobRadar profile and, if the profile is empty, fills it in with you through a few questions. Then it reviews new jobs on a schedule: a verdict in Claude's comment, a CV for the best ones, the link on the company's site.":
    "Создай задачу разбора вакансий в своём AI: «{copy}» копирует готовую задачу. Один раз вставь её в чат со своим AI. Он спросит, оценивать ли вакансии по твоему профилю в JobRadar, а если профиль пустой, заполнит его вместе с тобой по нескольким вопросам. Дальше он сам разбирает новые вакансии по расписанию: вердикт в комментарии Claude, CV для лучших, ссылка на сайте компании.",
  "Copy the review task": "Скопировать задачу разбора",
  "Still loading, try again in a second": "Ещё загружается, попробуй через секунду",
  "Task copied. Paste it into a chat with your AI": "Задача скопирована. Вставь её в чат со своим AI",
  "“{disconnect}” on the Profile card cuts an app off at once.": "«{disconnect}» в карточке Профиля сразу отключает приложение.",
  "Connect Claude to JobRadar?": "Подключить Claude к JobRadar?",
  "Read jobs and applications": "Читать вакансии и отклики",
  "Change statuses and notes": "Менять статусы и заметки",
  "Allow": "Разрешить",
  "From the first run to applications and interviews.": "От первого прогона до откликов и собесов.",
  Steps: "Шаги",
  "Step {n}:": "Шаг {n}:",

  "Fresh jobs": "Свежие вакансии",
  "Collect fresh jobs": "Собери свежие вакансии",
  "“{run}” in the sidebar or on {today} crawls the boards and scores what's new on the server. You can close the tab.":
    "«{run}» в сайдбаре или на «{today}» обходит доски и оценивает новое на сервере. Можно закрыть вкладку.",
  "Boards crawled successfully in the last 3 hours are skipped.":
    "Доски, которые успешно обошли за последние 3 часа, пропускаются.",
  "Your run only picks up what the auto-run missed: new boards, boards it didn't reach, and boards that failed.":
    "Твой прогон добирает только то, что пропустил автозапуск: новые доски, доски, до которых он не дошёл, и доски с ошибкой.",
  "The auto-run starts on its own on a schedule; its times are shown on {today}.":
    "Автозапуск идёт сам по расписанию, его время видно на «{today}».",
  "The auto-run crawls the boards on its own, on a schedule the master sets.":
    "Автозапуск сам обходит доски по расписанию, которое задаёт мастер.",

  "What fits": "Что подходит",
  "Tell it what fits you": "Расскажи, что тебе подходит",
  "{profile}, four steps. Everything here is about you only.": "«{profile}», четыре шага. Всё здесь касается только тебя.",
  "“{prompt}” copies a prompt: paste it into Claude or ChatGPT with your resume, and the assistant drafts the profile text.":
    "«{prompt}» копирует промпт: вставь его в Claude или ChatGPT вместе с резюме, и ассистент соберёт текст профиля.",
  "The profile text is the only thing scoring sees. After editing it, save it and press “{rescore}”.":
    "Текст профиля — единственное, что видит скоринг. После правки сохрани его и нажми «{rescore}».",
  "“Must contain” tags: without a match, the job never reaches the model.":
    "Теги «должно содержать»: без совпадения вакансия не дойдёт до модели.",
  "“Must not contain” tags: one match and the job is filtered out.":
    "Теги «не должно содержать»: одно совпадение — и вакансия отсеяна.",
  "The blacklist hides a company from you only; everyone else still sees it.":
    "Чёрный список прячет компанию только от тебя, остальные её видят.",

  "Add a company to track": "Добавь компанию",
  "{resources} → {sources}. A board you add shows up for everyone.":
    "«{resources}» → «{sources}». Добавленная доска появляется у всех.",
  "Paste career-page links, one per line. The ATS is detected automatically.":
    "Вставь ссылки на страницы карьеры, по одной в строке. ATS определится сам.",
  "“{add}” checks each link and connects the board. Anything it doesn't recognize stays in the field.":
    "«{add}» проверяет каждую ссылку и подключает доску. Нераспознанное остаётся в поле.",
  "“{run}” on a row crawls only that board, without a full run.":
    "«{run}» в строке обходит только эту доску, без полного прогона.",
  "Moss — via Ashby, 12 jobs": "Moss — через Ashby, 12 вакансий",

  "The feed": "Разбор ленты",
  "Go through the feed": "Разбери ленту",
  "{jobs}, the “{new}” tab. The score shows how close a job is to your profile.":
    "«{jobs}», вкладка «{new}». Score показывает, насколько вакансия близка к профилю.",
  "“{applied}” moves the job to {applied} and into your stats.":
    "«{applied}» переносит вакансию в «{applied}» и в статистику.",
  "“{later}” sets it aside in the “{later}” tab; press it again to bring the job back.":
    "«{later}» откладывает её во вкладку «{later}», повторное нажатие возвращает.",
  "“{hide}” takes it out of the feed into the “{hidden}” tab, where “{restore}” brings it back. Opening a card hides nothing by itself.":
    "«{hide}» убирает её из ленты во вкладку «{hidden}», оттуда её вернёт «{restore}». Само открытие карточки ничего не скрывает.",

  "The card": "Карточка",
  "The job card": "Карточка вакансии",
  "The job is on the left. In the job list, the company name opens all of its jobs.":
    "Слева вакансия. В списке вакансий название компании открывает все её вакансии.",
  "Interview stages appear once you mark “{interview}”. “+ {add}” adds a stage with a date; the pencil and the trash can edit and delete it.":
    "Этапы интервью появляются, когда отмечен «{interview}». «+ {add}» добавляет этап с датой, карандаш и корзина правят и удаляют.",
  "Only you see the notes, and they save themselves.": "Заметки видишь только ты, они сохраняются сами.",
  "On the right, “{ai}”: the score, why it is what it is, flags, and Claude's comment. Claude writes the comment and the CV link through the API.":
    "Справа «{ai}»: score, почему такой, флаги и комментарий Claude. Комментарий и ссылку на CV Claude пишет через API.",
  "HR screening": "HR-скрининг",
  "Technical interview": "Техническое интервью",
  "Sent my CV on 3 March, waiting for the recruiter…": "Отправил CV 3 марта, жду рекрутера…",

  Applications: "Отклики",
  "Keep track of applications": "Следи за откликами",
  "{applied} holds only what you marked yourself. {stats} counts your funnel, not everyone's.":
    "В «{applied}» только то, что ты отметил сам. «{stats}» считает твою воронку, а не общую.",
  "Applications are grouped: “{interview}”, “{waiting}”, “{rejected}”.":
    "Отклики разложены по группам: «{interview}», «{waiting}», «{rejected}».",
  "On the card, “{interview}” and “{rejected}” move the application along; press again to undo.":
    "На карточке «{interview}» и «{rejected}» двигают отклик дальше, повторное нажатие отменяет.",
  "With no reply for more than 14 days, the application gets a “{label}” mark.":
    "Если ответа нет дольше 14 дней, у отклика появляется метка «{label}».",
  "“{own}” is for when you applied somewhere that isn't in the sources.":
    "«{own}» — если подался туда, чего нет в источниках.",

  "Compare models in the Lab": "Сравни модели в Лаборатории",
  "{lab} runs jobs that already have a score through several models and changes nothing in the jobs or their scores.":
    "«{lab}» прогоняет уже оценённые вакансии через несколько моделей и ничего не меняет ни в вакансиях, ни в оценках.",
  "Baseline is the current score from the database. It's a reference point, not the truth.":
    "База — текущий score из базы. Это точка отсчёта, а не истина.",
  "The small numbers are the scores from one model's repeats. Different numbers mean the model is unstable on this job.":
    "Мелкие числа — оценки из повторов одной модели. Разные числа значат, что модель нестабильна на этой вакансии.",
  "Δ is the model's mean minus the baseline. ⚠ flip means the repeats landed on opposite sides of the 70 threshold.":
    "Δ — среднее модели минус база. ⚠ переворот — повторы оказались по разные стороны порога 70.",
  "Filters: only disagreements, only with errors, only labeled jobs.":
    "Фильтры: только расхождения, только с ошибками, только размеченные вакансии.",
  Baseline: "База",
}
