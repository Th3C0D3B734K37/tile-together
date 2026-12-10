CXX ?= c++
PKG_CONFIG ?= pkg-config
HYPRLAND_CFLAGS := $(shell $(PKG_CONFIG) --cflags hyprland)

tile-together-drag.so: titlebar-drag.cpp
	$(CXX) $(CPPFLAGS) $(CXXFLAGS) $(HYPRLAND_CFLAGS) -std=c++23 -O2 -Wall -Wextra -fPIC -shared $< $(LDFLAGS) -o $@

.PHONY: clean
clean:
	rm -f tile-together-drag.so
