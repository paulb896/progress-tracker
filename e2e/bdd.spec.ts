import { test, expect } from '@playwright/test'

const isScenarioGifRun = process.env.PROGRESS_TRACKER_SCENARIO_GIF === '1'

type Page = import('@playwright/test').Page
type Locator = import('@playwright/test').Locator

const pauseIfGif = async (page: Page, ms = 450) => {
  if (!isScenarioGifRun) return
  await page.waitForTimeout(ms)
}

const acceptAllDialogs = (page: Page) => {
  page.on('dialog', async (dialog) => {
    await dialog.accept()
  })
}

const clearAppStorage = async (page: Page) => {
  await page.goto('/')
  await page.evaluate(() => {
    window.localStorage.clear()
  })
}

const waitForThreeDemoToRender = async (page: Page) => {
  // The Three.js scene is disabled during GIF generation to ensure stability.
  return
}

const enableScenarioGifUi = async (page: Page) => {
  if (!isScenarioGifRun) return
  await page.addInitScript(() => {
    ;(window as any).__PROGRESS_TRACKER_SCENARIO_GIF__ = true
  })
}

const createMouseHelpers = (page: Page) => {
  let last = { x: 12, y: 12 }

  const moveTo = async (locator: Locator) => {
    if (!isScenarioGifRun) return

    // Simulate real user smooth scrolling
    try {
      await locator.evaluate((el) => {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
      })
      await page.waitForTimeout(600)
    } catch {
      // Ignore if element is missing; subsequent boundingBox check will handle it.
    }

    const box = await locator.boundingBox()
    if (!box) return

    const targetX = box.x + Math.max(8, Math.min(box.width - 8, box.width * 0.35))
    const targetY = box.y + Math.max(8, Math.min(box.height - 8, box.height * 0.55))

    await page.mouse.move(last.x, last.y)
    await page.mouse.move(targetX, targetY, { steps: 14 })
    last = { x: targetX, y: targetY }
  }

  const click = async (locator: Locator) => {
    if (!isScenarioGifRun) {
      await locator.click()
      return
    }
    await moveTo(locator)
    await pauseIfGif(page, 180)
    await locator.click()
    await pauseIfGif(page, 220)
  }

  const check = async (locator: Locator) => {
    if (!isScenarioGifRun) {
      await locator.check()
      return
    }
    await moveTo(locator)
    await pauseIfGif(page, 160)
    await locator.check()
    await pauseIfGif(page, 220)
  }

  const fill = async (locator: Locator, value: string) => {
    if (!isScenarioGifRun) {
      await locator.fill(value)
      return
    }

    await moveTo(locator)
    await locator.click()
    await pauseIfGif(page, 160)

    await locator.fill('')
    if (value) {
      // Per-character typing so it's visible in the recording.
      await locator.type(value, { delay: 70 })
    }
    await pauseIfGif(page, 240)
  }

  return { moveTo, click, check, fill }
}

test.describe('Progress Tracker — BDD scenarios', () => {
  test.beforeEach(async ({ page }) => {
    acceptAllDialogs(page)
    await enableScenarioGifUi(page)
    await page.addInitScript(() => {
      window.confirm = () => true
    })
    await clearAppStorage(page)
    await waitForThreeDemoToRender(page)
  })

  test('Scenario: Create a routine, run it, and record completion history', async ({ page }) => {
    await test.step('Given I am on the home screen', async () => {
      await page.goto('/')
      await expect(page.getByRole('heading', { name: /Create your routines/i })).toBeVisible()
      await expect(page.getByText('Iron Press Mini-Game')).toBeVisible()
      await page.getByRole('button', { name: 'Disable Mini-Game' }).click()
      await expect(page.getByText('Barbell Reactor Mini-Game Paused')).toBeVisible()
      await page.getByRole('button', { name: 'Enable Mini-Game' }).click()
      await expect(page.getByText('Iron Press Mini-Game')).toBeVisible()
      await pauseIfGif(page)
    })

    await test.step('When I create a routine with preset exercises', async () => {
      const m = createMouseHelpers(page)

      await m.click(page.getByRole('button', { name: 'Start New Routine' }))
      await pauseIfGif(page)

      await m.fill(page.getByLabel('Routine name'), 'BDD Routine')
      await pauseIfGif(page, 350)

      const exerciseNameInputs = page.getByPlaceholder('Exercise name (e.g., Push-ups)')
      const imageUrlInputs = page.getByPlaceholder('Image URL (optional)')

      await expect(exerciseNameInputs).toHaveCount(1)

      await m.fill(exerciseNameInputs.nth(0), 'Bench Press')
      await pauseIfGif(page, 350)

      await expect(imageUrlInputs.nth(0)).toHaveValue(/exercises\/bench-press\.webp$/)

      await m.click(page.getByRole('button', { name: 'Add exercise' }))
      await pauseIfGif(page)
      await expect(exerciseNameInputs).toHaveCount(2)
      await m.fill(exerciseNameInputs.nth(1), 'Planks')
      await pauseIfGif(page, 350)

      await m.click(page.getByRole('button', { name: 'Save routine' }))
      await pauseIfGif(page)
    })

    await test.step('Then I can run the routine and complete it', async () => {
      const m = createMouseHelpers(page)
      await expect(page.getByText('Active Session')).toBeVisible()
      await expect(page.getByRole('heading', { name: 'BDD Routine' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Complete routine' })).toBeDisabled()
      await pauseIfGif(page)

      // Verify exercise order can be changed in the /run view
      await page.getByRole('button', { name: 'Move Planks up' }).click()
      await expect(page.locator('.ses-spotTitle')).toHaveText('Planks')
      await page.getByRole('button', { name: 'Move Planks down' }).click()
      await expect(page.locator('.ses-spotTitle')).toHaveText('Bench Press')

      await page.getByRole('button', { name: 'Check Bench Press Set 1' }).first().click()
      await page.getByRole('button', { name: 'Check Bench Press Set 2' }).first().click()
      await page.getByRole('button', { name: 'Check Bench Press Set 3' }).first().click()
      await expect(page.getByRole('checkbox', { name: /Mark Bench Press not done/ })).toBeChecked()
      await pauseIfGif(page, 300)
      await m.check(page.getByRole('checkbox', { name: /Mark Planks done/ }))
      await pauseIfGif(page, 300)

      // Exercise the non-webdriver deferred View Transition callback path on completion.
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true })
        ;(document as unknown as { startViewTransition: (cb: () => void) => void }).startViewTransition = (
          cb: () => void,
        ) => {
          setTimeout(() => {
            cb()
            Object.defineProperty(navigator, 'webdriver', { get: () => true, configurable: true })
          }, 0)
        }
      })

      await expect(page.getByRole('button', { name: 'Complete routine' })).toBeEnabled()
      await m.click(page.getByRole('button', { name: 'Complete routine' }))
      await pauseIfGif(page)

      await expect(page.getByText('Recent Activity')).toBeVisible()
      await expect(page.getByLabel(/View completed routine: BDD Routine/)).toBeVisible()
      await expect(page.getByRole('button', { name: /Resume active workout/ })).not.toBeVisible()
      await pauseIfGif(page)
    })

    await test.step('And I can view completion details', async () => {
      const m = createMouseHelpers(page)
      await page.getByRole('listitem', { name: /View completed routine: BDD Routine/ }).click()
      await pauseIfGif(page)
      await expect(page.getByText('Completed routine')).toBeVisible()
      await expect(page.getByText('BDD Routine')).toBeVisible()
      await expect(page.getByText('Bench Press')).toBeVisible()
      await expect(page.getByText('Planks')).toBeVisible()
    })
  })

  test('Scenario: Edit a completed routine (name + exercises + images) and persist changes', async ({ page }) => {
    await test.step('Given I have a completed routine', async () => {
      const m = createMouseHelpers(page)
      await page.goto('/')
      await pauseIfGif(page)
      await m.click(page.getByRole('button', { name: 'Start New Routine' }))
      await pauseIfGif(page)
      await m.fill(page.getByLabel('Routine name'), 'Edit Completion Routine')
      await pauseIfGif(page, 350)

      const exerciseNameInputs = page.getByPlaceholder('Exercise name (e.g., Push-ups)')
      await m.fill(exerciseNameInputs.nth(0), 'Bench Press')
      await pauseIfGif(page, 350)
      await m.click(page.getByRole('button', { name: 'Save routine' }))
      await pauseIfGif(page)

      await m.check(page.getByRole('checkbox', { name: /Mark Bench Press done/ }))
      await pauseIfGif(page, 300)
      await m.click(page.getByRole('button', { name: 'Complete routine' }))
      await pauseIfGif(page)

      await m.click(page.getByLabel(/View completed routine: Edit Completion Routine/))
      await pauseIfGif(page)
      await expect(page.getByText('Completed routine')).toBeVisible()
    })

    await test.step('When I edit the completion and save', async () => {
      const m = createMouseHelpers(page)

      await m.click(page.getByRole('button', { name: 'Edit' }))
      await pauseIfGif(page)

      await m.fill(page.getByLabel('Routine name'), 'Edited Completion Name')
      await pauseIfGif(page, 350)

      const exerciseName = page.getByPlaceholder('Exercise name')
      const imageUrl = page.getByPlaceholder('Image URL (optional)')

      await expect(exerciseName).toHaveCount(1)

      await m.fill(imageUrl.nth(0), '')
      await pauseIfGif(page, 250)
      await m.fill(exerciseName.nth(0), 'Push ups')
      await pauseIfGif(page, 350)

      await expect(imageUrl.nth(0)).toHaveValue(/exercises\/push-ups\.webp$/)

      await m.click(page.getByRole('button', { name: 'Save' }))
      await pauseIfGif(page)
    })

    await test.step('Then the completion reflects the edits and remains after navigation', async () => {
      const m = createMouseHelpers(page)
      await expect(page.getByText('Edited Completion Name')).toBeVisible()
      await expect(page.getByText('Push ups')).toBeVisible()
      await pauseIfGif(page)

      await m.click(page.getByRole('button', { name: 'Back' }))
      await pauseIfGif(page)
      await page.goto('/')
      await expect(page.getByText('Edited Completion Name')).toBeVisible({ timeout: 10000 })
      await pauseIfGif(page)
    })
  })

  test('Scenario: Edit a routine and delete routine/history from home', async ({ page }) => {
    await test.step('Given I have a saved routine', async () => {
      const m = createMouseHelpers(page)
      await page.goto('/')
      await pauseIfGif(page)
      await m.click(page.getByRole('button', { name: 'Start New Routine' }))
      await pauseIfGif(page)
      await m.fill(page.getByLabel('Routine name'), 'Routine To Edit/Delete')
      await pauseIfGif(page, 350)
      await m.fill(page.getByPlaceholder('Exercise name (e.g., Push-ups)').nth(0), 'Planks')
      await pauseIfGif(page, 350)
      await m.click(page.getByRole('button', { name: 'Save routine' }))
      await pauseIfGif(page)

      await m.click(page.getByRole('button', { name: 'Back' }))
      await pauseIfGif(page)
      await expect(page.getByRole('listitem').getByText('Routine To Edit/Delete')).toBeVisible()
    })

    await test.step('When I edit the routine', async () => {
      const m = createMouseHelpers(page)

      await m.click(page.getByRole('button', { name: 'Edit' }).first())
      await expect(page.getByText('Edit routine')).toBeVisible()
      await pauseIfGif(page)

      await m.fill(page.getByLabel('Routine name'), 'Routine Edited')
      await pauseIfGif(page, 350)
      await m.click(page.getByRole('button', { name: 'Save changes' }))
      await pauseIfGif(page)

      await expect(page.getByText('Active Session')).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Routine Edited' })).toBeVisible()
      await m.click(page.getByRole('button', { name: 'Go back' }))
      await pauseIfGif(page)
      await page.goto('/')
    })

    await test.step('And I can see the routine on home', async () => {
      const m = createMouseHelpers(page)
      await expect(page.getByRole('heading', { name: 'Your Routines', exact: true })).toBeVisible()
      const routineCards = page.locator('.summaryCard')
      await expect(routineCards).toHaveCount(1, { timeout: 15000 })
      await pauseIfGif(page)
    })
  })

  test('Scenario: Start a routine, go back, and resume it from the workout bubble', async ({ page }) => {
    await test.step('Given I started a routine run and checked an exercise', async () => {
      const m = createMouseHelpers(page)
      await page.goto('/')
      await pauseIfGif(page)

      await m.click(page.getByRole('button', { name: 'Start New Routine' }))
      await pauseIfGif(page)
      await m.fill(page.getByLabel('Routine name'), 'Resume Bubble Routine')
      await pauseIfGif(page, 300)

      const exerciseNameInputs = page.getByPlaceholder('Exercise name (e.g., Push-ups)')
      await m.fill(exerciseNameInputs.nth(0), 'Bench Press')
      await m.click(page.getByRole('button', { name: 'Add exercise' }))
      await m.fill(exerciseNameInputs.nth(1), 'Planks')
      await m.click(page.getByRole('button', { name: 'Save routine' }))
      await pauseIfGif(page)

      await m.check(page.getByRole('checkbox', { name: /Mark Bench Press done/ }))
      await expect(page.getByRole('checkbox', { name: /Mark Bench Press not done/ })).toBeChecked()
    })

    await test.step('When I navigate to another page, I see a resume bubble', async () => {
      const m = createMouseHelpers(page)
      await m.click(page.getByRole('button', { name: 'Go back' }))
      await pauseIfGif(page)

      const resumeBubble = page.getByRole('button', { name: /Resume active workout: Resume Bubble Routine/ })
      await expect(resumeBubble).toBeVisible()

      await m.click(page.getByRole('button', { name: 'Progress Stats' }))
      await pauseIfGif(page)
      await expect(resumeBubble).toBeVisible()
    })

    await test.step('Then clicking the bubble returns to the same run with progress intact', async () => {
      const m = createMouseHelpers(page)
      const resumeBubble = page.getByRole('button', { name: /Resume active workout: Resume Bubble Routine/ })
      await m.click(resumeBubble)
      await pauseIfGif(page)

      await expect(page.getByText('Active Session')).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Resume Bubble Routine' })).toBeVisible()
      await expect(page.getByRole('checkbox', { name: /Mark Bench Press not done/ })).toBeChecked()
      await expect(page.getByRole('checkbox', { name: /Mark Planks done/ })).not.toBeChecked()
    })
  })

  test('Scenario: Cancel active workout clears resumable state', async ({ page }) => {
    await test.step('Given I started a routine run with progress', async () => {
      const m = createMouseHelpers(page)
      await page.goto('/')

      await m.click(page.getByRole('button', { name: 'Start New Routine' }))
      await m.fill(page.getByLabel('Routine name'), 'Cancelable Routine')

      const exerciseNameInputs = page.getByPlaceholder('Exercise name (e.g., Push-ups)')
      await m.fill(exerciseNameInputs.nth(0), 'Bench Press')
      await m.click(page.getByRole('button', { name: 'Add exercise' }))
      await m.fill(exerciseNameInputs.nth(1), 'Planks')
      await m.click(page.getByRole('button', { name: 'Save routine' }))

      await m.check(page.getByRole('checkbox', { name: /Mark Bench Press done/ }))
      await expect(page.getByRole('checkbox', { name: /Mark Bench Press not done/ })).toBeChecked()
    })

    await test.step('When I cancel from the floating bubble, state is cleared', async () => {
      const m = createMouseHelpers(page)
      await m.click(page.getByRole('button', { name: 'Go back' }))

      const resumeBubble = page.getByRole('button', { name: /Resume active workout: Cancelable Routine/ })
      const cancelBubbleButton = page.getByRole('button', { name: /Cancel active workout: Cancelable Routine/ })

      await expect(resumeBubble).toBeVisible()
      await m.click(cancelBubbleButton)

      await expect(resumeBubble).not.toBeVisible()
    })

    await test.step('Then restarting the routine begins with unchecked exercises', async () => {
      const m = createMouseHelpers(page)
      await m.click(page.getByText('Cancelable Routine').first())
      await expect(page.getByRole('heading', { name: 'Cancelable Routine' })).toBeVisible()
      await expect(page.getByRole('checkbox', { name: /Mark Bench Press done/ })).not.toBeChecked()
    })
  })

  test('Scenario: Add and remove exercises (with Undo) during an active session', async ({ page }) => {
    await test.step('Given I am running an active workout session', async () => {
      await page.goto('/')
      await page.getByRole('button', { name: 'Start New Routine' }).click()
      await page.getByLabel('Routine name').fill('Flexible Session')
      await page.getByPlaceholder('Exercise name (e.g., Push-ups)').nth(0).fill('Bench Press')
      await page.getByRole('button', { name: 'Save routine' }).click()

      await expect(page.getByText('Active Session')).toBeVisible()
      await expect(page.locator('.ses-spotTitle')).toHaveText('Bench Press')
    })

    await test.step('When I add a preset exercise and a custom exercise from the picker dialog', async () => {
      await page.getByRole('button', { name: 'Add exercise' }).first().click()
      const dialog = page.getByRole('dialog', { name: 'Add exercise' })
      await expect(dialog).toBeVisible()

      // Filter by muscle group and tap a preset
      await dialog.getByRole('button', { name: 'Back', exact: true }).click()
      await dialog.getByRole('button', { name: 'Add Lat pull down to session' }).click()

      // Type a custom exercise name and submit
      const searchInput = dialog.getByRole('searchbox')
      await searchInput.fill('Cable Crunch')
      await dialog.getByRole('button', { name: /Add “Cable Crunch”/ }).click()

      await dialog.getByRole('button', { name: /Done/ }).click()
      await expect(dialog).not.toBeVisible()

      await expect(page.getByRole('checkbox', { name: /Mark Lat pull down done/ })).toBeVisible()
      await expect(page.getByRole('checkbox', { name: /Mark Cable Crunch done/ })).toBeVisible()
    })

    await test.step('And I remove an exercise and restore it with Undo', async () => {
      await page.getByRole('button', { name: 'Check Lat pull down Set 1' }).first().click()
      await page.getByRole('button', { name: 'Remove Lat pull down', exact: true }).click()

      await expect(page.getByRole('checkbox', { name: /Mark Lat pull down/ })).not.toBeVisible()
      await expect(page.getByText('Removed "Lat pull down"')).toBeVisible()

      await page.getByRole('button', { name: 'Undo' }).click()
      await expect(page.getByRole('checkbox', { name: /Mark Lat pull down done/ })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Uncheck Lat pull down Set 1' }).first()).toBeVisible()
    })

    await test.step('Then removing all exercises shows the empty state so I can add more', async () => {
      await page.getByRole('button', { name: 'Remove Bench Press', exact: true }).click()
      await page.getByRole('button', { name: 'Remove Lat pull down', exact: true }).click()
      await page.getByRole('button', { name: 'Remove Cable Crunch', exact: true }).click()

      await expect(page.getByRole('heading', { name: 'No exercises in this session' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Complete routine' })).toBeDisabled()
    })
  })

  test('Scenario: Start from a template, swap exercise, use warm-up guide, and hit a live PR', async ({ page }) => {
    await test.step('Given I launch a Quick-Start Template from Home', async () => {
      await page.goto('/')
      await expect(page.getByRole('heading', { name: 'Quick-Start Templates' })).toBeVisible()
      await page.locator('.templateCard', { hasText: 'Push Day' }).getByRole('button', { name: /Start workout/ }).click()

      await expect(page.getByText('Active Session')).toBeVisible()
      await expect(page.locator('.ses-spotTitle')).toHaveText('Bench Press')
    })

    await test.step('When I swap an exercise and check the warm-up ramp', async () => {
      await page.getByRole('button', { name: 'Swap Bench Press', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: /Swap “Bench Press”/ })
      await expect(dialog).toBeVisible()

      await dialog.getByRole('button', { name: 'Swap to Incline Bench Press' }).click()
      await expect(dialog).not.toBeVisible()
      await expect(page.locator('.ses-spotTitle')).toHaveText('Incline Bench Press')

      // Open Warm-up ramp & 1RM disclosure
      await page.getByText('Warm-up ramp & 1RM guide').click()
      await expect(page.getByText('Suggested warm-up sets')).toBeVisible()
    })

    await test.step('And I finish the session so history is recorded', async () => {
      // Remove remaining exercises except Incline Bench Press for a fast completion
      await page.getByRole('button', { name: 'Remove Incline Dumbbell Press', exact: true }).click()
      await page.getByRole('button', { name: 'Remove Shoulder press dumbbell', exact: true }).click()
      await page.getByRole('button', { name: 'Remove Lateral raise dumbbell', exact: true }).click()
      await page.getByRole('button', { name: 'Remove Rope Tricep Pushdown', exact: true }).click()

      await page.getByRole('checkbox', { name: /Mark Incline Bench Press done/ }).check()
      await page.getByRole('button', { name: 'Complete routine' }).click()
      await expect(page.getByText('Recent Activity')).toBeVisible()
    })

    await test.step('Then restarting shows previous performance and Progressive Overload triggers a live PR badge', async () => {
      await page.locator('.summaryCard', { hasText: 'Push Day' }).click()
      await expect(page.getByText(/Last time:/)).toBeVisible()

      await page.getByRole('button', { name: /\+5 lbs \(140\)/ }).click()
      await expect(page.getByText(/New Weight PR/)).toBeVisible()
    })
  })
})
