package my.autotrace.drive;

import static org.junit.Assert.*;

import org.junit.Test;

/**
 * Example local unit test, which will execute on the development machine (host).
 *
 * @see <a href="http://d.android.com/tools/testing">Testing documentation</a>
 */
public class ExampleUnitTest {

    @Test
    public void decodeRpmAndRejectInvalidPayload() throws Exception {
        assertEquals(1726.0, Obd.decode(12, "41 0C 1A F8", false), 0.001);
        assertNull(Obd.decode(12, "NO DATA", false));
        assertFalse(Obd.allowed.contains("04"));
    }
}

