import { ourStory } from "../../content/our-story.js"
import { siteConfig } from "../../site.config.js"
import { safeMediaSrc } from "../lib/order.js"
import { el } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("story")
setPageMeta({
  title: `${ourStory.title} · ${siteConfig.siteName}`,
  description: siteConfig.showOurStory ? ourStory.dedication : `${siteConfig.siteName} story page is turned off.`,
})

if (!siteConfig.showOurStory) {
  main.append(el("section", { class: "page-intro" }, [
    el("h1", {}, "Our Story"),
    el("p", {}, "This page is turned off. The draft copy is still in the project, and showOurStory in site.config.js can publish it later."),
  ]))
} else {
renderStory()
}

function renderStory() {
const photo = ourStory.photo || {}
const src = safeMediaSrc(photo.src)

main.append(
  el("section", { class: "page-intro" }, [
    el("p", { class: "kicker" }, ourStory.kicker),
    el("h1", {}, ourStory.title),
    el("p", { class: "dedication" }, ourStory.dedication),
  ]),
  ourStory.draftNotice ? note(ourStory.draftNotice) : null,
  el("figure", { class: "photo-slot" }, [
    el("div", { class: "photo-frame" }, src
      ? el("img", { src, alt: stripTodo(photo.alt) || siteConfig.logo.alt })
      : el("div", { class: "photo-empty" }, [
          el("span", { class: "todo-flag" }, "TODO"),
          "Historic photo or logo",
        ])),
    el("figcaption", {}, caption(photo.caption)),
  ]),
  el("div", { class: "story-copy" }, (ourStory.paragraphs || []).map((paragraph) => paragraphBlock(paragraph))),
)

function note(text) {
  return el("div", { class: "card todo-card" }, paragraphBlock(text))
}

function paragraphBlock(text) {
  const todo = /^TODO:\s*/.exec(text)
  if (!todo) return el("p", {}, text)
  return el("p", { class: "todo" }, [
    el("span", { class: "todo-flag" }, "TODO"),
    text.slice(todo[0].length),
  ])
}

function caption(text) {
  const todo = /^TODO:\s*/.exec(text || "")
  if (!text) return ""
  if (!todo) return text
  return el("span", {}, [
    el("span", { class: "todo-flag" }, "TODO"),
    text.slice(todo[0].length),
  ])
}

function stripTodo(text) {
  return String(text || "").replace(/^TODO:\s*/, "")
}
}

