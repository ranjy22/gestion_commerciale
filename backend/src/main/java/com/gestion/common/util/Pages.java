package com.gestion.common.util;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

public final class Pages {

    private Pages() {
    }

    public static Pageable of(int page, int size, Sort sort) {
        int s = Math.min(Math.max(size, 1), 200);
        return PageRequest.of(Math.max(page, 0), s, sort);
    }
}
