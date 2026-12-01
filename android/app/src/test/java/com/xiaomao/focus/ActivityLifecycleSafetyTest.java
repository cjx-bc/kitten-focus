package com.xiaomao.focus;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class ActivityLifecycleSafetyTest {
    private static final class FakeDialogHandle implements FocusBlockActivity.DialogSlot.Handle {
        boolean showing = true;
        int dismissCount = 0;

        @Override
        public boolean isShowing() {
            return showing;
        }

        @Override
        public void dismiss() {
            dismissCount++;
            showing = false;
        }
    }

    private static final class FakeWebTarget implements MainActivity.WebEventTarget {
        boolean alive = true;
        final List<Runnable> posted = new ArrayList<>();
        final List<String> evaluatedScripts = new ArrayList<>();

        @Override
        public boolean isAlive() {
            return alive;
        }

        @Override
        public void post(Runnable task) {
            posted.add(task);
        }

        @Override
        public void evaluateJavascript(String script) {
            evaluatedScripts.add(script);
        }

        void flushPosts() {
            List<Runnable> copy = new ArrayList<>(posted);
            posted.clear();
            for (Runnable r : copy) {
                r.run();
            }
        }
    }

    @Test
    public void dialogSlotDismissesPriorAndActiveDialogsOnReplaceAndDestroy() {
        FocusBlockActivity.DialogSlot slot = new FocusBlockActivity.DialogSlot();
        FakeDialogHandle first = new FakeDialogHandle();
        FakeDialogHandle second = new FakeDialogHandle();

        slot.replace(first);
        assertTrue(slot.hasActive());

        slot.replace(second);
        assertEquals(1, first.dismissCount);
        assertFalse(first.showing);
        assertTrue(slot.hasActive());

        // Stale dismiss callback for the first dialog must not clear the second dialog
        slot.clearIfMatch(first);
        assertTrue(slot.hasActive());

        slot.dismiss();
        assertEquals(1, second.dismissCount);
        assertFalse(second.showing);
        assertFalse(slot.hasActive());

        // Repeated dismiss on destroy/finish is a safe no-op
        slot.dismiss();
        assertEquals(1, second.dismissCount);
    }

    @Test
    public void mainActivityWebEventDispatchSkipsDestroyedOrNullWebViewSafely() {
        MainActivity.dispatchWebEvent(null, "focus-return-request");

        FakeWebTarget deadBeforePost = new FakeWebTarget();
        deadBeforePost.alive = false;
        MainActivity.dispatchWebEvent(deadBeforePost, "focus-return-request");
        assertTrue(deadBeforePost.posted.isEmpty());
        assertTrue(deadBeforePost.evaluatedScripts.isEmpty());

        FakeWebTarget destroyedBeforeRun = new FakeWebTarget();
        MainActivity.dispatchWebEvent(destroyedBeforeRun, "recovery-return-request");
        assertEquals(1, destroyedBeforeRun.posted.size());
        destroyedBeforeRun.alive = false;
        destroyedBeforeRun.flushPosts();
        assertTrue(destroyedBeforeRun.evaluatedScripts.isEmpty());

        FakeWebTarget aliveTarget = new FakeWebTarget();
        MainActivity.dispatchWebEvent(aliveTarget, "lock-return-request");
        aliveTarget.flushPosts();
        assertEquals(1, aliveTarget.evaluatedScripts.size());
        assertEquals("window.dispatchEvent(new Event('lock-return-request'))", aliveTarget.evaluatedScripts.get(0));
    }
}
