# Spec 001 — Resilient data source

**Status:** Approved.

## Context and goal
The gallery currently loads artworks from the Art Institute of Chicago API, which Cloudflare blocks with
403 responses. When that happens, the site shows only "Network error. Please check your connection.",
which is both empty and untruthful: it blames the visitor's connection for a server-side problem.
This feature replaces the data source with the public Cleveland Museum of Art collection, restricted to
works by women artists. Whenever the live source fails, the gallery shows works from a local fallback
together with a message that states the specific cause of the failure. The goal is a site that never
stays empty and an interface that tells apart each kind of error instead of showing a generic message.

## Users / actors
- **Visitor:** browses, searches and filters the gallery and opens artwork details.
- **Cleveland Museum of Art public API:** the live data source (external, outside our control).

## User stories
- US1: As a visitor, I want to see artworks even when the live source fails, so that the site is never empty.
- US2: As a visitor, I want a message that tells me what actually went wrong, so that I am not told to fix a problem that is not mine.
- US3: As a visitor, I want to retry the live source when the failure may be temporary, so that I can get the live collection without reloading the page.
- US4: As a visitor, I want artwork details to open even when the details cannot be loaded, so that I still see what is already known about the work.

## Functional requirements (acceptance criteria in EARS)

### Collection and source
- RF-1: THE SYSTEM SHALL obtain the gallery artworks live from the Cleveland Museum of Art public API.
- RF-2: THE SYSTEM SHALL request 40 artworks from the live source.
- RF-3: THE SYSTEM SHALL request only artworks that the source classifies as by women artists.
- RF-4: THE SYSTEM SHALL request only artworks that have an image available.
- RF-5: THE SYSTEM SHALL no longer request data from the Art Institute of Chicago API.
- RF-6: IF the source returns between 1 and 39 valid artworks, THEN THE SYSTEM SHALL display those artworks without falling back.

### Failure classification
Applies to every request to the live source (gallery and detail) unless a requirement says otherwise.
The rules are listed in order of precedence: connection state first, then HTTP status, then body.
- RF-7: IF the device reports that it has no network connection before a request is made, THEN THE SYSTEM SHALL treat it as an "offline" failure.
- RF-8: IF the device reports that it has no network connection before a request is made, THEN THE SYSTEM SHALL NOT make the request.
- RF-9: WHEN a response is received, THE SYSTEM SHALL determine the outcome from its HTTP status code.
- RF-10: THE SYSTEM SHALL evaluate the response body only when the HTTP status is from 200 to 299.
- RF-11: IF the source responds with HTTP status 403, THEN THE SYSTEM SHALL treat it as an "access denied" failure.
- RF-12: IF the source responds with HTTP status 429, THEN THE SYSTEM SHALL treat it as a "too many requests" failure.
- RF-13: IF the source responds with an HTTP status from 500 to 599, THEN THE SYSTEM SHALL treat it as a "server error" failure.
- RF-14: IF the source responds with any HTTP status outside 200–299 that is not 403, 429 or 500–599, THEN THE SYSTEM SHALL treat it as an "unexpected response" failure.
- RF-15: IF a request attempt has not finished receiving the HTTP response, including its body, 8 seconds after it starts, THEN THE SYSTEM SHALL abandon the attempt and treat it as a "timeout" failure.
- RF-16: IF a request attempt ends without any HTTP response before 8 seconds have passed, THEN THE SYSTEM SHALL treat it as a "source unreachable" failure.
- RF-17: IF the body of a 2xx gallery response is not valid JSON, THEN THE SYSTEM SHALL treat it as a "malformed data" failure.
- RF-18: IF the body of a 2xx gallery response does not contain a list of artworks, THEN THE SYSTEM SHALL treat it as a "malformed data" failure.
- RF-19: IF the list of artworks in a gallery response is empty, THEN THE SYSTEM SHALL treat it as a "no artworks" failure.
- RF-20: IF no artwork remains after discarding the artworks without an id, THEN THE SYSTEM SHALL treat it as a "no artworks" failure.

### Incomplete artworks
- RF-21: IF an artwork has no id, THEN THE SYSTEM SHALL discard it.
- RF-22: IF two or more artworks share the same id, THEN THE SYSTEM SHALL keep only the first occurrence.
- RF-23: IF an artwork's title is missing, empty or only whitespace, THEN THE SYSTEM SHALL display it as "Untitled".
- RF-24: IF an artwork has no artist, THEN THE SYSTEM SHALL display "Unknown artist".
- RF-25: IF an artwork has no type, THEN THE SYSTEM SHALL display "Unknown type".
- RF-26: IF an artwork has no image, THEN THE SYSTEM SHALL display the existing image placeholder.
- RF-27: IF at least one displayed live artwork has no type, THEN THE SYSTEM SHALL offer "Unknown type" as a category filter.
- RF-28: THE SYSTEM SHALL give every artwork image the alternative text "<title> by <artist>", using the displayed values including defaults (for example, "Untitled by Unknown artist").
- RF-29: IF an artwork displays the image placeholder, THEN THE SYSTEM SHALL give the placeholder the same alternative text as RF-28.

### Initial loading
- RF-30: WHILE the gallery has not yet displayed live artworks, fallback artworks or the "fallback unavailable" message, THE SYSTEM SHALL display "Loading…" in the gallery.

### Fallback and messages
- RF-31: WHEN a gallery request fails with any failure type from RF-7 to RF-20, THE SYSTEM SHALL display the artworks from the local fallback.
- RF-32: WHEN the system displays the local fallback, THE SYSTEM SHALL display the gallery message that corresponds to the failure type (see "Gallery failure messages").
- RF-33: THE SYSTEM SHALL use a different gallery message for each of the nine failure types.
- RF-34: Each gallery message displayed together with fallback artworks SHALL state that the displayed artworks are a local selection.
- RF-35: Only the "offline" messages SHALL refer to the visitor's connection.
- RF-36: THE "server error" messages SHALL include the actual HTTP status code received (for example, "error 503").
- RF-37: THE "unexpected response" messages SHALL include the actual HTTP status code received (for example, "error 404").
- RF-38: WHILE the gallery displays the local fallback, THE SYSTEM SHALL keep search and category filters working on the fallback artworks.

### Retry policy
- RF-39: IF a gallery request fails with a "server error" failure, THEN THE SYSTEM SHALL automatically retry that request once before showing the result.
- RF-40: RF-39 SHALL apply to every gallery request, including requests started by the "Retry" button.
- RF-41: THE SYSTEM SHALL NOT retry artwork detail requests automatically.
- RF-42: IF the automatic retry also fails, THEN THE SYSTEM SHALL display the message for the failure type of the automatic retry.
- RF-43: WHERE the current failure type is "server error", "offline", "source unreachable", "too many requests" or "timeout", THE SYSTEM SHALL display a "Retry" button next to the gallery message.
- RF-44: WHERE the current failure type is "access denied", "unexpected response", "no artworks" or "malformed data", THE SYSTEM SHALL NOT display a "Retry" button.
- RF-45: THE SYSTEM SHALL NOT retry automatically for any failure type other than "server error".
- RF-46: WHEN the visitor activates the "Retry" button, THE SYSTEM SHALL request the live source again.
- RF-47: WHILE a retry requested by the visitor is in progress and fallback artworks are displayed, THE SYSTEM SHALL keep the fallback artworks visible.
- RF-48: WHILE a retry requested by the visitor is in progress, THE SYSTEM SHALL disable the "Retry" button.
- RF-49: WHILE a retry requested by the visitor is in progress, THE SYSTEM SHALL replace the "Retry" button's text with "Retrying…".
- RF-50: WHEN a retry requested by the visitor succeeds, THE SYSTEM SHALL replace the fallback artworks with the live artworks.
- RF-51: WHEN a retry requested by the visitor succeeds, THE SYSTEM SHALL remove the gallery message.
- RF-52: WHEN a retry requested by the visitor succeeds, THE SYSTEM SHALL keep the search text the visitor had entered.
- RF-53: WHEN a retry requested by the visitor succeeds, THE SYSTEM SHALL keep the category the visitor had selected.
- RF-54: IF the selected category does not exist among the live artworks after a successful retry, THEN THE SYSTEM SHALL select "All".
- RF-55: IF an artwork detail is open when a retry requested by the visitor succeeds, THEN THE SYSTEM SHALL keep that detail's content until the visitor closes it.
- RF-56: IF a retry requested by the visitor fails, THEN THE SYSTEM SHALL replace the gallery message with the message for the new failure type.
- RF-57: IF a retry requested by the visitor fails, THEN THE SYSTEM SHALL show or hide the "Retry" button according to the new failure type (RF-43, RF-44).

### Fallback unavailable
- RF-58: IF the local fallback cannot be loaded, cannot be read or contains no artworks, THEN THE SYSTEM SHALL display the message "The artworks are not available right now." in the gallery.
- RF-59: IF the local fallback cannot be loaded, cannot be read or contains no artworks, THEN THE SYSTEM SHALL display a "Retry" button next to that message.
- RF-60: WHILE a retry requested from the "fallback unavailable" state is in progress, THE SYSTEM SHALL keep the "fallback unavailable" message visible.
- RF-61: WHEN the visitor activates "Retry" from the "fallback unavailable" state, THE SYSTEM SHALL request the live source first.
- RF-62: IF the live source fails after a retry from the "fallback unavailable" state, THEN THE SYSTEM SHALL try to load the local fallback again.
- RF-63: IF the local fallback loads after a retry from the "fallback unavailable" state, THEN THE SYSTEM SHALL display the fallback artworks with the gallery message for the live failure type.
- RF-64: IF the local fallback fails again after a retry from the "fallback unavailable" state, THEN THE SYSTEM SHALL keep the "fallback unavailable" message and its "Retry" button.

### Artwork detail
- RF-65: WHILE the gallery displays the local fallback, THE SYSTEM SHALL fill the artwork detail only from the local fallback data.
- RF-66: WHILE the gallery displays the local fallback, THE SYSTEM SHALL NOT contact the live source when the visitor opens an artwork detail.
- RF-67: WHEN the visitor opens an artwork detail while the gallery displays live artworks, THE SYSTEM SHALL open the detail immediately with the data already shown on the artwork's card.
- RF-68: WHILE the detail request for an artwork is in progress, THE SYSTEM SHALL display "Loading details…" inside the detail.
- RF-69: WHEN the detail request succeeds, THE SYSTEM SHALL replace "Loading details…" with the full artwork details.
- RF-70: IF the body of a 2xx detail response cannot be read as an artwork, THEN THE SYSTEM SHALL treat it as a "malformed data" failure.
- RF-71: IF the detail request fails, THEN THE SYSTEM SHALL keep the card data in the detail.
- RF-72: IF the detail request fails, THEN THE SYSTEM SHALL replace "Loading details…" with the detail message that corresponds to the failure type (see "Detail failure messages").

### Local fallback content
- RF-73: THE local fallback SHALL contain at least 24 artworks with distinct ids.
- RF-74: THE local fallback artworks SHALL cover at least 3 different types, not counting "Unknown type".
- RF-75: Every local fallback artwork SHALL have a real type.
- RF-76: THE local fallback SHALL contain only Cleveland Museum of Art artworks that the source classifies as by women artists.
- RF-77: THE local fallback SHALL contain only artworks that the source marks as Open Access (CC0).
- RF-78: Every local fallback artwork SHALL have an image served from the site itself, so that it displays without access to the source.
- RF-79: Every local fallback image SHALL be at most 843 pixels wide.
- RF-80: Every local fallback image file SHALL be at most 150 KB.
- RF-81: Every local fallback artwork SHALL include detail data: description, technique, dimensions, creation date and culture.

### Source attribution in the interface
- RF-82: THE browser tab title SHALL name the Cleveland Museum of Art.
- RF-83: THE page SHALL have a meta description that names the Cleveland Museum of Art and states that the gallery shows works by women artists.
- RF-84: THE sharing title (Open Graph) SHALL name the Cleveland Museum of Art.
- RF-85: THE sharing description (Open Graph) SHALL name the Cleveland Museum of Art and state that the gallery shows works by women artists.
- RF-86: THE main heading of the page SHALL name the Cleveland Museum of Art.
- RF-87: THE header subheading SHALL name the Cleveland Museum of Art and state that the gallery shows works by women artists.
- RF-88: THE header long description SHALL name the Cleveland Museum of Art as the live data source.
- RF-89: THE page SHALL NOT contain any text, including alternative text and metadata, that names the Art Institute of Chicago as the data source.

### Empty search or category result
- RF-90: IF the search text or the selected category leaves no artwork to show, THEN THE SYSTEM SHALL display the message 'No works found'.
  This is an empty result, not a failure: it never shows a "Retry" button and does not replace a gallery failure message.

### Artwork detail fields
- RF-91: THE artwork detail SHALL label its fields, in this order: "Artist", "Date", "Culture", "Technique", "Dimensions", "Description".
- RF-92: IF a detail field has no value, THEN THE SYSTEM SHALL NOT display that field or its label.

## Gallery failure messages
Shown in the gallery together with the fallback artworks (RF-32 to RF-37), except the last row.

| Failure type | Message | Retry |
|---|---|---|
| Offline | "You appear to be offline. Showing a local selection of works." | Yes |
| Source unreachable | "The Cleveland Museum of Art could not be reached. Showing a local selection of works." | Yes |
| Access denied (403) | "The Cleveland Museum of Art denied access to its collection (error 403). Showing a local selection of works." | No |
| Too many requests (429) | "The Cleveland Museum of Art is receiving too many requests right now (error 429). Showing a local selection of works." | Yes |
| Server error (5xx) | "The Cleveland Museum of Art's server had an error (error &lt;actual status code&gt;). Showing a local selection of works." | Yes, after 1 automatic retry |
| Unexpected response | "The Cleveland Museum of Art returned an unexpected response (error &lt;actual status code&gt;). Showing a local selection of works." | No |
| Timeout | "The Cleveland Museum of Art did not respond within 8 seconds. Showing a local selection of works." | Yes |
| No artworks | "The Cleveland Museum of Art returned no works. Showing a local selection of works." | No |
| Malformed data | "The Cleveland Museum of Art returned data that could not be read. Showing a local selection of works." | No |
| Fallback unavailable (RF-58) | "The artworks are not available right now." | Yes |

RF-34 applies only to the first nine rows.

## Detail failure messages
Shown inside the artwork detail, below the card data (RF-72). They do not mention a local selection
and never offer "Retry" or an automatic retry. "No artworks" does not apply to a single artwork.

| Failure type | Message |
|---|---|
| Offline | "You appear to be offline. Full details for this work could not be loaded." |
| Source unreachable | "The Cleveland Museum of Art could not be reached. Full details for this work could not be loaded." |
| Access denied (403) | "The Cleveland Museum of Art denied access to its collection (error 403). Full details for this work could not be loaded." |
| Too many requests (429) | "The Cleveland Museum of Art is receiving too many requests right now (error 429). Full details for this work could not be loaded." |
| Server error (5xx) | "The Cleveland Museum of Art's server had an error (error &lt;actual status code&gt;). Full details for this work could not be loaded." |
| Unexpected response | "The Cleveland Museum of Art returned an unexpected response (error &lt;actual status code&gt;). Full details for this work could not be loaded." |
| Timeout | "The Cleveland Museum of Art did not respond within 8 seconds. Full details for this work could not be loaded." |
| Malformed data | "The Cleveland Museum of Art returned data that could not be read. Full details for this work could not be loaded." |

## Non-functional requirements
- **Waiting time:** each request attempt waits at most 8 seconds; with the automatic retry for a server error, the gallery waits at most 16 seconds for the live source.
- **Accessibility:** the failure messages and the "Retry" button meet WCAG AA contrast.
- **Accessibility:** the "Retry" button can be reached and activated with the keyboard.
- **Security:** text that comes from the source or from the local fallback is always displayed as plain text and is never interpreted as HTML.
- **Language:** all interface text, including the failure messages, is in English.

## Constitution exception
The principle "the site never stays empty" has one accepted, explicit exception: the "fallback
unavailable" state (RF-58 to RF-64), in which the live source and the local fallback have both failed.
Because the fallback images are served from the site itself (RF-78), this state is expected to be
nearly impossible in practice.

## Edge cases
- The device reports being offline: no request is made and the result is "offline" (RF-7, RF-8).
- The device loses the connection during a request: the attempt ends without a response, so the result is "source unreachable" if it ended before 8 seconds, or "timeout" otherwise (RF-15, RF-16).
- A 403 arrives with an unreadable body: the HTTP status decides and the result is "access denied"; the body is never evaluated (RF-9, RF-10).
- The automatic retry after a 5xx fails with a different type (for example, a timeout): the message shows the type of the automatic retry (RF-42).
- A visitor's "Retry" gets a 5xx: the request is retried automatically once before the result is shown (RF-40).
- A readable list of artworks where none has an id: "no artworks", not "malformed data" (RF-20).
- The source returns 12 valid artworks: those 12 are shown, without the fallback and without a message (RF-6).
- Some live artworks lack a title, artist, type or image: they are shown with the visible defaults (RF-23 to RF-26), not discarded.
- A title made only of spaces: shown as "Untitled" (RF-23).
- The detail request gets a 404: "unexpected response" with the actual code (RF-14, RF-72).
- The detail request gets a 5xx: the detail keeps the card data and shows the "server error" detail message; there is no automatic retry and no "Retry" button in the detail (RF-41).
- A visitor activates "Retry" while a category that only exists in the fallback is selected, and the retry succeeds: the category falls back to "All" (RF-54) and the search text is kept (RF-52).
- A fallback artwork's detail is open when "Retry" succeeds: the detail keeps its fallback content until closed (RF-55).
- The live source fails and the local fallback cannot be loaded either: the gallery shows "The artworks are not available right now." with a "Retry" button (RF-58, RF-59).
- "Retry" from that state fails on the live source but the fallback now loads: the fallback is shown with the live failure's message (RF-62, RF-63).
- An image of an artwork fails to load: the existing retry-with-backoff and placeholder behavior applies unchanged (see "Out of scope").

## Out of scope
- Keeping the Art Institute of Chicago API as a secondary source or second fallback.
- Pagination or "load more".
- Caching live artworks in the browser to reuse as a fallback on later visits.
- Any change to the existing retry-with-backoff and placeholder behavior for individual image loads; it is kept as it is.
- Visual changes to the gallery design beyond the failure messages, the "Retry" button and the loading texts.
- Filters by other identities (Black American, Latine and Hispanic, Jewish, Asian American, etc.).
- Renaming the repository or the Netlify subdomain.
- A "Retry" button or automatic retry inside the artwork detail.
- Reacting automatically when the device's connection comes back; the visitor uses "Retry".
- Honoring the waiting time that the source indicates with a 429 response.
- A full technical rewrite of README.md (planned as a separate spec); only the corrections listed in "Completion criteria" are in scope.

## Completion criteria
- Every RF has at least one passing automated test, except RF-82 to RF-89, which are checked manually.
- The local fallback content (RF-73 to RF-81) is verified by automated tests over the fallback data, not at runtime.
- The "Security" non-functional requirement has a passing automated test.
- WCAG AA contrast of the failure messages and "Retry" button, and keyboard access to "Retry", are checked manually.
- Manual demo in the browser of each of the nine gallery failure types showing the fallback, its message and the expected presence or absence of "Retry".
- Manual demo of the "fallback unavailable" state with its message and "Retry".
- Manual demo of a successful "Retry" that keeps the search text and the selected category.
- Manual demo of a live artwork detail showing "Loading details…" and then the full details.
- AGENTS.md is updated: the project description names the Cleveland Museum of Art, and the note about IIIF 403 responses from the Art Institute of Chicago is removed or rewritten.
- README.md is corrected: it names the Cleveland Museum of Art and the selection of works by women artists, and the "Known issues" section about IIIF 403 responses is removed or rewritten.
- `npm run build` completes without errors.

## Open questions
None.
