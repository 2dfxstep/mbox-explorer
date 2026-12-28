# Сторонние компоненты

Проект MBOX Explorer собирается в один HTML-файл и включает следующие библиотеки. Все распространяются по разрешительным лицензиям.

| Компонент | Версия | Лицензия | Назначение |
|---|---|---|---|
| react, react-dom | 18.3.1 | MIT | UI |
| @gravity-ui/uikit | 8.4.0 | MIT | Дизайн-система и компоненты |
| @gravity-ui/icons | 2.25.0 | MIT | Иконки |
| dompurify | 3.5.2 | Apache-2.0 / MPL-2.0 (двойная) | Санитизация HTML |
| postal-mime | 4.3.0 | MIT-0 | Разбор MIME |
| fflate | 0.8.4 | MIT | Формирование ZIP (этап 4) |

Инструменты разработки (не попадают в итоговый файл): Vite (MIT), TypeScript (Apache-2.0), Vitest (MIT), vite-plugin-singlefile (MIT), @vitejs/plugin-react (MIT), jsdom (MIT).

Копии текстов лицензий доступны в каталогах соответствующих пакетов (`node_modules/<package>/LICENSE*`) и в исходных репозиториях проектов.
