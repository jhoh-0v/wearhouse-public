package com.wearhouse.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class BearerTokenAuthenticationFilterTest {

    private final TestBearerTokenAuthenticationFilter filter = new TestBearerTokenAuthenticationFilter();

    @Test
    void weatherEndpointsRequireBearerTokenFiltering() {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/weather/current");

        assertThat(filter.shouldSkip(request)).isFalse();
    }

    private static class TestBearerTokenAuthenticationFilter extends BearerTokenAuthenticationFilter {

        TestBearerTokenAuthenticationFilter() {
            super(null, new ObjectMapper());
        }

        boolean shouldSkip(MockHttpServletRequest request) {
            return shouldNotFilter(request);
        }
    }
}
