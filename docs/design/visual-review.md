# Visual review

The reviewer should be able to answer three questions at normal viewing size. Where am I? Who needs me? What can I do next?

## Capture the evidence

- Use the running build with synthetic data in a temporary directory. Record the commit, launch steps, fixture, browser, viewport, zoom, clock, time zone and relevant settings. Keep real workspace names, credentials, notifications and personal sessions out of frame.
- For each affected state, show the baseline and proposed build with matching camera, pose, data and framing. For a new scene, include the approved treatment. Link to reference material only where sharing is permitted. Describe intentional differences.
- Keep a full, unannotated frame so reviewers can judge scale, clipping and competing controls. Add crops or callouts alongside it when useful.
- For major visual work, check 1440 × 900, 1280 × 720 and 390 × 844 CSS pixels at normal zoom. Include the main view and the most crowded interaction at each size. Check zoom, keyboard focus, reduced motion, empty and disconnected states where applicable.
- For motion or interaction, attach a continuous, normal-speed walkthrough. Aim for 30–90 seconds per journey. Start before the action, use the visible controls or documented keys, and hold on the outcome long enough to read it. Include the return path. Describe any fixture triggers or skipped steps and give timestamps for longer clips.
- Attach media to the PR or link reviewer-accessible artifacts tied to the revision. Check access and playback. Keep generated captures out of the source tree unless they are approved project assets.

## Independent review

First watch the journey without narration. Try to identify the destination, the player, the companion, the worker and the next action. Then replay it with the acceptance criteria open. Check the moments between the screenshots, especially panel opening, interruption, movement behind furniture and recovery.

| Category | What earns a 2 |
| --- | --- |
| Composition | Landmarks, entrances and the selected location read clearly at normal size. The most important action draws the eye first. |
| Light and atmosphere | Visible sources explain light and shadow. Occupied and empty areas remain distinguishable across lighting states. |
| Identity | The player, companion and individual workers remain recognizable through movement and selection. |
| Environmental detail | Objects communicate the room's purpose and preserve clear walking routes. Decorative cues do not imply unobserved work. |
| Information hierarchy | Names, states, questions and actions remain legible together. Shape or text reinforces colour. |
| Interaction | Focus and selection are clear. Opening, closing or moving a panel keeps the relevant subject and controls usable. |
| Spatial navigation | Travel preserves orientation. People, furniture and foreground layers have believable depth and avoid obstructing signals. |
| Visual consistency | Scale, silhouettes, palette, typography and motion follow the approved treatment across scenes. |

Score each applicable category **0** for missing or broken, **1** for a functional prototype with visible problems, **2** for meeting the bar above, or **3** for exceptional execution. Cite a frame or timestamp and explain the score. Explain any inapplicable category.

**Every applicable category must score at least 2.** Obscured identity, critical status or a required control blocks acceptance regardless of scores. The contributor can self-check. A separate reviewer records the decision.

Use one row per category in the review.

| Category | Score | Frame or timestamp | Observation and required change |
| --- | --- | --- | --- |
| Identity | 1 | 00:14 | The companion label covers the selected worker's name. Both must remain readable. |
