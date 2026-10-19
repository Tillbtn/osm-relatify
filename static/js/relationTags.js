import { requestCalcBusRoute } from "./waysRoute.js"

const interestingTags = ["fixme", "note", "from", "via", "to", "network", "operator", "roundtrip"]
const tagMaxLength = 255

const editTags = document.getElementById("edit-tags")
const editTagsBtn = document.getElementById("edit-tags-btn")
const tagChangesElement = document.getElementById("tag-changes")
const tagsModalElement = document.getElementById("tags-modal")
const tagsModal = new bootstrap.Modal(tagsModalElement, { backdrop: "static" })
const tagsForm = tagsModalElement.querySelector("form")
const tagRows = tagsModalElement.querySelector(".tag-rows")
const tagError = tagsModalElement.querySelector(".tag-error")
const addTagBtn = tagsModalElement.querySelector(".btn-add")

// the current tags on OSM
let osmTags = {}
// the tags including the user edits
export let relationTags = null
// the user edits: {key: {old, new}}, null means that the tag does not exist
export let tagChanges = {}

const diffTags = (oldTags, newTags) => {
    const result = {}
    for (const key of new Set([...Object.keys(oldTags), ...Object.keys(newTags)])) {
        const change = { old: oldTags[key] ?? null, new: newTags[key] ?? null }
        if (change.old !== change.new) result[key] = change
    }
    return result
}

const applyTagChanges = (tags, changes) => {
    const result = { ...tags }
    for (const [key, change] of Object.entries(changes)) {
        if (change.new === null) delete result[key]
        else result[key] = change.new
    }
    return result
}

export const processRelationTags = (data) => {
    if (data) {
        // keep the edits when more data is downloaded or the relation is reloaded
        const tags = data.fetchMerge ? applyTagChanges(data.osmTags, tagChanges) : data.tags
        osmTags = data.osmTags
        setRelationTags(tags)
    } else {
        tagsModal.hide()
        osmTags = {}
        relationTags = null
        tagChanges = {}
    }
}

const setRelationTags = (tags) => {
    relationTags = tags
    tagChanges = diffTags(osmTags, tags)
    renderTags()
}

const createTagRow = (key) => {
    const row = document.createElement("tr")
    const keyCell = row.insertCell()
    keyCell.className = "key"
    keyCell.textContent = key
    const valueCell = row.insertCell()
    valueCell.className = "value"

    const change = tagChanges[key]
    if (change) {
        for (const [tagName, value] of [
            ["del", change.old],
            ["ins", change.new],
        ]) {
            if (value === null) continue
            const element = document.createElement(tagName)
            element.textContent = value
            if (valueCell.hasChildNodes()) valueCell.append(" → ")
            valueCell.append(element)
        }
    } else {
        valueCell.textContent = relationTags[key]
    }

    return row
}

const renderTags = () => {
    const changedKeys = Object.keys(tagChanges)
    editTags.replaceChildren()

    const nameOrRef = (relationTags.name ?? relationTags.ref ?? "").trim()
    if (nameOrRef) {
        const cell = editTags.insertRow().insertCell()
        cell.colSpan = 2
        cell.textContent = nameOrRef
    }

    for (const key of new Set([...interestingTags, ...changedKeys]))
        if (relationTags[key] || tagChanges[key]) editTags.append(createTagRow(key))

    tagChangesElement.classList.toggle("d-none", changedKeys.length === 0)
    tagChangesElement.querySelector("tbody").replaceChildren(...changedKeys.map(createTagRow))
}

// must match get_route_type in main.py
const getRouteType = (tags) => {
    if (!["route", "disused:route", "was:route"].includes(tags.type)) return null
    const specifier = tags[tags.type]
    if (specifier === "bicycle") return "bicycle"
    if (tags["public_transport:version"] !== "2") return null
    if (specifier === "trolleybus") return "bus"
    return ["bus", "tram"].includes(specifier) ? specifier : null
}

const createInput = (className, label, value) => {
    const input = document.createElement("input")
    input.type = "text"
    input.className = `form-control form-control-sm ${className}`
    input.placeholder = label
    input.setAttribute("aria-label", label)
    input.spellcheck = false
    input.value = value

    // return untouched values as they are, inputs strip line breaks
    const initialValue = input.value
    const read = () => (input.value === initialValue ? value : input.value.trim())
    return [input, read]
}

const addRow = (key = "", value = "") => {
    const row = document.createElement("div")
    row.className = "tag-row"

    const [keyInput, readKey] = createInput("tag-key", "Key", key)
    const [valueInput, readValue] = createInput("tag-value", "Value", value)

    const removeBtn = document.createElement("button")
    removeBtn.type = "button"
    removeBtn.className = "btn btn-sm btn-outline-danger btn-remove"
    removeBtn.title = "Remove tag"
    removeBtn.setAttribute("aria-label", "Remove tag")
    removeBtn.textContent = "✕"
    removeBtn.onclick = () => row.remove()

    row.append(keyInput, valueInput, removeBtn)
    row.readTag = () => [readKey(), readValue()]
    tagRows.append(row)
    return keyInput
}

// returns the entered tags, throws an error with a message for the user if they are invalid
const readTags = () => {
    const entries = new Map()

    for (const row of tagRows.children) {
        const [key, value] = row.readTag()
        if (!key && !value) continue
        if (!key) throw new Error(`The value "${value}" has no key`)
        if (!value) throw new Error(`The tag "${key}" has no value, use ✕ to remove it`)
        if (entries.has(key)) throw new Error(`The key "${key}" is used more than once`)
        // count characters like OSM does, not UTF-16 units
        if ([...key].length > tagMaxLength || [...value].length > tagMaxLength)
            throw new Error(`The tag "${key}" is longer than ${tagMaxLength} characters`)
        entries.set(key, value)
    }

    const tags = Object.fromEntries(entries)
    const routeType = getRouteType(osmTags)
    if (getRouteType(tags) !== routeType) throw new Error(`The relation must remain a supported ${routeType} route`)
    return tags
}

editTagsBtn.onclick = () => {
    tagError.textContent = ""
    tagRows.replaceChildren()
    for (const [key, value] of Object.entries(relationTags)) addRow(key, value)
    tagsModal.show()
}

addTagBtn.onclick = () => addRow().focus()

tagsForm.addEventListener("submit", (e) => {
    e.preventDefault()

    try {
        setRelationTags(readTags())
    } catch (error) {
        tagError.textContent = error.message
        return
    }

    tagsModal.hide()
    // the warnings depend on the tags
    requestCalcBusRoute()
})
