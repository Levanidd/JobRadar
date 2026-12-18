/** Russian for the redesigned Settings screen at /v2/#settings. Keys are the English strings passed to t(). */
export const ru: Record<string, string> = {
  "Personal data": "Личные данные",
  "Filled fields show as copy buttons on every job, at the right of its actions.":
    "Заполненные поля появятся в каждой вакансии маленькими кнопками справа от действий: нажатие копирует значение.",
  "Personal data saved": "Личные данные сохранены",
  Email: "Почта",
  Phone: "Телефон",
  "Copied: {field}": "Скопировано: {field}",
  "Copy {field}": "Скопировать: {field}",
  "Copy personal data": "Скопировать личные данные",
  "Could not copy to the clipboard": "Не удалось скопировать в буфер обмена",
  Duplicates: "Дубли",
  "Recomputes duplicate keys for open jobs, then unlinks copies that turned out to be in another place. Unlinked copies go back to scoring. Nothing is deleted.":
    "Пересчитывает ключи дублей у открытых вакансий, затем отвязывает копии, которые оказались в другом месте. Отвязанные копии снова уходят на скоринг. Ничего не удаляется.",
  "Recount duplicates": "Пересчитать дубли",
  "Recounting…": "Пересчитываю…",
  "Keys: batch {done}, changed {changed}": "Ключи: пачка {done}, изменено {changed}",
  "Links: batch {done}, unlinked {changed}": "Связи: пачка {done}, отвязано {changed}",
  "Done: keys changed {keys}, copies unlinked {links}": "Готово: ключей изменено {keys}, копий отвязано {links}",
  "Everything about the system as a whole rather than one person's search.":
    "Всё, что касается системы целиком, а не поиска одного человека.",
  "Settings sections": "Разделы настроек",
  "Request batches, newest first. The arrow on a row lists every request in the batch.":
    "Пачки запросов, новые сверху. Стрелка в строке раскрывает каждый запрос пачки.",

  "Key {key} is set": "Ключ {key} задан",
  "Key {key} is not set.": "Ключ {key} не задан.",
  "Low is cheaper and faster, High is more expensive and more thorough. Thinking is billed as output, so that is what drives the bill. If the model does not support the chosen level, the request is retried with the model's own value.":
    "Низкий уровень — дешевле и быстрее, высокий — дороже и основательнее. Размышления оплачиваются как выход, поэтому именно они определяют счёт. Если модель не поддерживает выбранный уровень, запрос повторится с её собственным значением.",
  Low: "Низкий",
  High: "Высокий",

  "Next: today at {time}": "Следующий: сегодня в {time}",
  "Next: tomorrow at {time}": "Следующий: завтра в {time}",
  "Auto-run is off": "Автозапуск выключен",
  "Start time, Berlin": "Время запуска, Берлин",
  "Start time, {zone}": "Время запуска, {zone}",
  "New time": "Новое время",

  Pages: "Страницы",
  Result: "Итог",
  "Sources with errors": "Источники с ошибкой",
  "{count} err.": "{count} ош.",
  "of which reasoning {count}": "из них размышления {count}",
  When: "Когда",
  Time: "Время",
  Details: "Подробности",
  "Requests in the batch": "Запросы пачки",

  "this is you": "это вы",
  "Token hidden": "Токен скрыт",
  "Back to settings": "К настройкам",
}
